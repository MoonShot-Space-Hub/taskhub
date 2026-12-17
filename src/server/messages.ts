import "server-only";
import { z } from "zod";
import { istDate } from "@/lib/dates";
import { isReactionEmoji } from "@/lib/emoji";
import { hasCompanyView, isTopLevel } from "@/lib/permissions";
import { mayPostAnnouncement } from "./announcements";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { taskLink } from "@/lib/notifications";
import { filePreview } from "@/lib/chat-files";
import { canPostInChat, recordChatFile } from "./chat-files";
import { adminsOnlyBlocks, markGroupCreated } from "./groups";
import { notify, type Alert } from "./notify";
import { loadPeopleFacts } from "./people-facts";
import { createTask, newTaskInput, type TaskResult } from "./tasks";

/** Chat writes: zod → permission checks → service-role write naming the actor. */

export type ChatError =
  | "notAllowed"
  | "notFound"
  | "emptyMessage"
  | "nameRequired"
  | "membersRequired"
  | "teamRequired"
  | "reasonRequired"
  | "generic";

export type ChatResult = { ok: true; id?: string } | { ok: false; error: ChatError };

type Db = ReturnType<typeof createServiceClient>;

async function isMember(db: Db, conversationId: string, employeeId: string) {
  const { data } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .eq("employee_id", employeeId)
    .is("left_at", null)
    .maybeSingle();
  return Boolean(data);
}

/** Finds or starts the direct chat between the actor and another person. */
export async function openDirectChat(actor: CurrentEmployee, otherId: string): Promise<ChatResult> {
  if (!z.uuid().safeParse(otherId).success || otherId === actor.id) {
    return { ok: false, error: "notFound" };
  }
  const db = createServiceClient(actor.id);
  const other = (await loadPeopleFacts(db, [otherId])).get(otherId);
  if (!other || !other.active || other.isHidden) return { ok: false, error: "notFound" };

  const dmKey = [actor.id, otherId].sort().join(":");
  const { data: existing } = await db
    .from("conversations")
    .select("id")
    .eq("dm_key", dmKey)
    .maybeSingle<{ id: string }>();
  if (existing) return { ok: true, id: existing.id };

  const { data, error } = await db
    .from("conversations")
    .insert({ kind: "dm", title: "", dm_key: dmKey, created_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    // Someone may have started the same chat a moment ago.
    const { data: again } = await db
      .from("conversations")
      .select("id")
      .eq("dm_key", dmKey)
      .maybeSingle<{ id: string }>();
    return again ? { ok: true, id: again.id } : fail("open chat", error?.message);
  }
  const { error: membersError } = await db.from("conversation_members").insert([
    { conversation_id: data.id, employee_id: actor.id },
    { conversation_id: data.id, employee_id: otherId },
  ]);
  return membersError ? fail("add chat members", membersError.message) : { ok: true, id: data.id };
}

export const groupInput = z.object({
  title: z.string().trim().min(1, "nameRequired").max(80),
  memberIds: z.array(z.uuid()).min(1, "membersRequired").max(100),
});

/** Anyone can make a group with anyone. */
export async function createGroup(
  actor: CurrentEmployee,
  raw: z.input<typeof groupInput>,
): Promise<ChatResult> {
  const parsed = groupInput.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    return {
      ok: false,
      error: message === "nameRequired" || message === "membersRequired" ? message : "generic",
    };
  }
  const db = createServiceClient(actor.id);
  const facts = await loadPeopleFacts(db, parsed.data.memberIds);
  const members = [...facts.values()].filter((p) => p.active && !p.isHidden && p.id !== actor.id);
  if (members.length === 0) return { ok: false, error: "membersRequired" };

  const { data, error } = await db
    .from("conversations")
    .insert({ kind: "group", title: parsed.data.title, created_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("create group", error?.message);

  // upsert: the Super Admin is already in every new group (database trigger), and may
  // also be the maker or one of the picked members.
  const { error: membersError } = await db.from("conversation_members").upsert(
    [actor.id, ...members.map((m) => m.id)].map((employeeId) => ({
      conversation_id: data.id,
      employee_id: employeeId,
    })),
    { onConflict: "conversation_id,employee_id", ignoreDuplicates: true },
  );
  if (membersError) return fail("add group members", membersError.message);
  await markGroupCreated(db, data.id, actor.id);
  await notify(
    db,
    actor.id,
    members.map((m) => ({
      to: m.id,
      kind: "added_to_group" as const,
      link: `/messages/${data.id}`,
      params: { from: actor.name, group: parsed.data.title },
    })),
  );
  return { ok: true, id: data.id };
}

/**
 * Members post; only admins, the manager and owners post in announcements.
 * Direct messages and announcements ring the phone; team and group chats only
 * raise the unread count (43 people ringing for every team message is too much).
 */
export async function sendMessage(
  actor: CurrentEmployee,
  conversationId: string,
  body: string,
  {
    silent = false,
    replyTo = null,
    mentions = [],
    file = null,
    fileId: givenFileId = null,
    forwarded = false,
  }: {
    silent?: boolean;
    replyTo?: string | null;
    mentions?: string[];
    file?: unknown;
    /** A file row already made for this chat (forwarding, sharing from My Notes). */
    fileId?: string | null;
    forwarded?: boolean;
  } = {},
): Promise<ChatResult> {
  const text = body.trim().slice(0, 10_000);
  if (!text && !file && !givenFileId) return { ok: false, error: "emptyMessage" };
  if (!z.uuid().safeParse(conversationId).success) return { ok: false, error: "notFound" };

  const db = createServiceClient(actor.id);
  const { data: conversation } = await db
    .from("conversations")
    .select("id, kind, title, team_id")
    .eq("id", conversationId)
    .maybeSingle<{ id: string; kind: string; title: string | null; team_id: string | null }>();
  if (!conversation || !(await isMember(db, conversationId, actor.id))) {
    return { ok: false, error: "notFound" };
  }
  if (conversation.kind === "announcement" && !(await mayPostAnnouncement(db, actor))) {
    return { ok: false, error: "notAllowed" };
  }
  if (!silent && (await adminsOnlyBlocks(actor, conversationId))) {
    return { ok: false, error: "notAllowed" };
  }
  const groupName = await conversationGroupName(db, conversation);

  const { data: memberRows } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  const memberIds = new Set((memberRows ?? []).map((m) => m.employee_id as string));

  // A reply points at a message in the same chat — or, in a personal chat, at a group
  // message both of us can still see ("Reply privately", like WhatsApp). Both people
  // must be current members of that group, so the quote never shows anyone a group
  // message they couldn't open themselves.
  let repliedTo: { id: string; sender_id: string | null } | null = null;
  if (replyTo && z.uuid().safeParse(replyTo).success) {
    const { data: original } = await db
      .from("messages")
      .select("id, sender_id, conversation_id, deleted_at")
      .eq("id", replyTo)
      .maybeSingle<{
        id: string;
        sender_id: string | null;
        conversation_id: string;
        deleted_at: string | null;
      }>();
    if (original?.conversation_id === conversationId) repliedTo = original;
    else if (original && !original.deleted_at && conversation.kind === "dm") {
      const checks = await Promise.all(
        [...memberIds].map((id) => isMember(db, original.conversation_id, id)),
      );
      if (memberIds.size > 0 && checks.every(Boolean)) repliedTo = original;
    }
  }
  // A photo / PDF / voice note uploaded for this chat.
  let fileId: string | null = givenFileId;
  let fileWords = "";
  if (file) {
    fileId = await recordChatFile(actor, conversationId, file);
    if (!fileId) return { ok: false, error: "generic" };
    const f = file as { mime: string; name: string };
    fileWords = filePreview(f.mime, f.name);
  }
  if (givenFileId && !fileWords) fileWords = "📎";
  // Only people in this chat can be @mentioned.
  const mentioned = [...new Set(mentions)].filter((id) => id !== actor.id && memberIds.has(id));

  const { data, error } = await db
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: actor.id,
      body: text,
      file_id: fileId,
      reply_to: repliedTo?.id ?? null,
      mentions: mentioned,
      forwarded,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("send message", error?.message);
  await markRead(actor, conversationId);

  if (!silent) {
    await alertChat(
      actor,
      conversation.kind,
      conversationId,
      [fileWords, text].filter(Boolean).join(" "),
      [...memberIds],
      mentioned,
      repliedTo,
      groupName,
    );
  }
  return { ok: true, id: data.id };
}

/**
 * The name to show for a chat: the team's own name for a team chat (its `title` is
 * only a fallback), otherwise the conversation's own `title` (a custom group's name,
 * "All HODs", "MV announcements"). A DM has no group to name — null.
 */
export async function conversationGroupName(
  db: ReturnType<typeof createServiceClient>,
  conversation: { kind: string; title: string | null; team_id: string | null },
): Promise<string | null> {
  if (conversation.kind === "dm") return null;
  if (conversation.kind === "team" && conversation.team_id) {
    const { data: team } = await db
      .from("teams")
      .select("name")
      .eq("id", conversation.team_id)
      .maybeSingle<{ name: string }>();
    if (team?.name) return team.name;
  }
  return conversation.title;
}

/**
 * Who hears about a new chat message:
 * direct messages and announcements ring everyone in them; in team and group chats
 * only people who were @mentioned or replied to are told (owner, 2026-12-16: "if
 * someone mentions someone else why am I seeing their notification" — a short try of
 * ringing everyone for every group message was taken back the same day).
 * Each message is its own phone alert (a unique tag), so Windows/Android pop a new
 * banner every time instead of quietly replacing the last one from that chat.
 */
export async function alertChat(
  actor: CurrentEmployee,
  kind: string,
  conversationId: string,
  text: string,
  memberIds: string[],
  mentioned: string[],
  repliedTo: { sender_id: string | null } | null,
  groupName: string | null = null,
) {
  const db = createServiceClient(actor.id);
  const link = `/messages/${conversationId}`;
  const params = { from: actor.name, text };
  // Mentions/replies never happen in a DM (see below), so a group name is always
  // known for them; an empty string is harmless if it ever isn't.
  const mentionParams = { ...params, group: groupName ?? "" };
  // Muted chats do not ring (an @mention or a reply to you still does, like WhatsApp).
  const { data: mutedRows } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .gt("muted_until", new Date().toISOString());
  const muted = new Set((mutedRows ?? []).map((r) => r.employee_id as string));
  memberIds = memberIds.filter((id) => !muted.has(id));
  const tag = `chat-${conversationId}-${Date.now().toString(36)}`;
  const alerts: Alert[] = [];
  if (kind === "dm" || kind === "announcement") {
    const everyone = kind === "dm" ? "new_message" : "announcement";
    for (const to of memberIds) {
      if (!mentioned.includes(to)) alerts.push({ to, kind: everyone, link, params, tag });
    }
  }
  if (kind !== "dm") {
    for (const to of mentioned) alerts.push({ to, kind: "mention", link, params: mentionParams });
    // In announcements everyone is already told; elsewhere a reply rings its author.
    const author = kind === "announcement" ? null : repliedTo?.sender_id;
    if (author && !mentioned.includes(author)) {
      alerts.push({ to: author, kind: "reply", link, params: mentionParams, tag });
    }
  }
  await notify(db, actor.id, alerts);
}

/** 👍 ✅ 🙏 ❤️ 😂 — tap to add, tap again to take back. */
export async function toggleReaction(
  actor: CurrentEmployee,
  messageId: string,
  emoji: string,
): Promise<ChatResult> {
  if (!isReactionEmoji(emoji)) return { ok: false, error: "generic" };
  if (!z.uuid().safeParse(messageId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: message } = await db
    .from("messages")
    .select("id, conversation_id")
    .eq("id", messageId)
    .maybeSingle<{ id: string; conversation_id: string }>();
  if (!message || !(await isMember(db, message.conversation_id, actor.id))) {
    return { ok: false, error: "notFound" };
  }

  const key = { message_id: messageId, employee_id: actor.id, emoji };
  const { data: existing } = await db
    .from("message_reactions")
    .select("removed_at")
    .match(key)
    .maybeSingle<{ removed_at: string | null }>();
  const { error } = existing
    ? await db
        .from("message_reactions")
        .update({ removed_at: existing.removed_at ? null : new Date().toISOString() })
        .match(key)
    : await db.from("message_reactions").insert(key);
  return error ? fail("react", error.message) : { ok: true };
}

/**
 * Pin one message at the top of a chat, for everyone in it (WhatsApp's "Pin"), or
 * take the pin away (messageId null). Anyone who may send in the chat may pin;
 * a new pin replaces the old one.
 */
export async function pinChatMessage(
  actor: CurrentEmployee,
  conversationId: string,
  messageId: string | null,
): Promise<ChatResult> {
  if (!z.uuid().safeParse(conversationId).success) return { ok: false, error: "notFound" };
  if (messageId !== null && !z.uuid().safeParse(messageId).success)
    return { ok: false, error: "notFound" };
  if (!(await canPostInChat(actor, conversationId))) return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  if (messageId) {
    const { data: message } = await db
      .from("messages")
      .select("id, conversation_id, kind, deleted_at")
      .eq("id", messageId)
      .maybeSingle<{
        id: string;
        conversation_id: string;
        kind: string;
        deleted_at: string | null;
      }>();
    if (
      !message ||
      message.conversation_id !== conversationId ||
      message.kind === "system" ||
      message.deleted_at
    )
      return { ok: false, error: "notFound" };
  }
  const { error } = await db
    .from("conversations")
    .update({
      pinned_message_id: messageId,
      pinned_message_at: messageId ? new Date().toISOString() : null,
      pinned_message_by: messageId ? actor.id : null,
    })
    .eq("id", conversationId);
  if (error) return fail("pin message", error.message);
  await db.from("messages").insert({
    conversation_id: conversationId,
    sender_id: actor.id,
    kind: "system",
    body: JSON.stringify({ e: "pinned", by: actor.id, on: messageId !== null }),
  });
  return { ok: true };
}

/** Pin / unpin a chat for myself (pinned chats stay on top, like WhatsApp). */
export async function setPinned(
  actor: CurrentEmployee,
  conversationId: string,
  pinned: boolean,
): Promise<ChatResult> {
  if (!z.uuid().safeParse(conversationId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("conversation_members")
    .update({ pinned_at: pinned ? new Date().toISOString() : null })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .is("left_at", null)
    .select("conversation_id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

export async function markRead(actor: CurrentEmployee, conversationId: string) {
  const db = createServiceClient(actor.id);
  // Only when something arrived since I last read it. The chat page calls this on
  // every render (each 15 s check, each live refresh), and every write here is also
  // pushed to every member's open chat as a "read" tick (2026-12-01).
  const { data: newest } = await db
    .from("messages")
    .select("created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ created_at: string }>();
  if (newest) {
    // Reading something always means it was delivered, so both move together here —
    // the only other writer of delivered_up_to_at (markDelivered, below) only ever
    // moves it forward on its own, so this keeps the natural invariant that it's
    // never behind last_read_at.
    const now = new Date().toISOString();
    await db
      .from("conversation_members")
      .update({ last_read_at: now, delivered_up_to_at: now })
      .eq("conversation_id", conversationId)
      .eq("employee_id", actor.id)
      .or(`last_read_at.is.null,last_read_at.lt."${newest.created_at}"`);
  }
  // Opening a chat I marked as unread takes the mark away, like WhatsApp.
  await db
    .from("conversation_members")
    .update({ marked_unread_at: null })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .not("marked_unread_at", "is", null);
  // Alerts about this chat (mentions, replies, announcements) are done once it is read.
  await db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("employee_id", actor.id)
    .is("read_at", null)
    .like("link", `/messages/${conversationId}%`);
}

/**
 * "Delivered": this employee's own authenticated client genuinely received the
 * message, over a live Realtime connection — called from the open chat's own
 * message subscription (regardless of tab visibility) and from the app-wide
 * listener for a conversation that isn't currently open (src/components/
 * notifications/alerts-provider.tsx). Never called from presence, a timer, or
 * just because a row exists in the database — this is the one and only place
 * `delivered_up_to_at` moves on its own, forward-only, same guard shape as
 * `last_read_at` above.
 */
export async function markDelivered(actor: CurrentEmployee, conversationId: string) {
  const db = createServiceClient(actor.id);
  const { data: newest } = await db
    .from("messages")
    .select("created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ created_at: string }>();
  if (!newest) return;
  await db
    .from("conversation_members")
    .update({ delivered_up_to_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .or(`delivered_up_to_at.is.null,delivered_up_to_at.lt."${newest.created_at}"`);
}

// ---------------------------------------------------------------------------
// "Ask another team": goes to that team's HOD (or the manager), who can turn it
// into a task with one tap.
// ---------------------------------------------------------------------------

export const askTeamInput = z.object({
  teamId: z.uuid("teamRequired"),
  message: z.string().trim().min(1, "reasonRequired").max(1000),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
});

export async function askAnotherTeam(
  actor: CurrentEmployee,
  raw: z.input<typeof askTeamInput>,
): Promise<ChatResult> {
  const parsed = askTeamInput.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    return {
      ok: false,
      error: message === "teamRequired" || message === "reasonRequired" ? message : "generic",
    };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  const { data: team } = await db
    .from("teams")
    .select("id, name, is_hidden")
    .eq("id", input.teamId)
    .maybeSingle<{ id: string; name: string; is_hidden: boolean }>();
  if (!team || team.is_hidden) return { ok: false, error: "teamRequired" };

  const { data: contactId } = await db.rpc("team_contact_for", { p_team: team.id });
  const { data, error } = await db
    .from("approvals")
    .insert({
      kind: "cross_team",
      requested_by: actor.id,
      approver_id: (contactId as string | null) ?? null,
      team_id: team.id,
      requested_due_date: input.dueDate && input.dueDate >= istDate() ? input.dueDate : null,
      message: input.message,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("ask another team", error?.message);

  // Tell the HOD: a bell alert with the one-tap answer on Home, and the same words in
  // a direct message so they can reply (that message does not ring a second time).
  if (contactId && contactId !== actor.id) {
    await notify(db, actor.id, [
      {
        to: contactId as string,
        kind: "request_received",
        link: "/",
        params: { from: actor.name, team: team.name, text: input.message },
      },
    ]);
    const chat = await openDirectChat(actor, contactId as string);
    if (chat.ok && chat.id) {
      await sendMessage(actor, chat.id, `📩 ${team.name}: ${input.message}`, { silent: true });
    }
  }
  return { ok: true, id: data.id };
}

async function loadRequest(db: Db, approvalId: string) {
  const { data } = await db
    .from("approvals")
    .select("id, kind, status, approver_id, team_id, requested_by, message, team:teams(name)")
    .eq("id", approvalId)
    .maybeSingle<{
      id: string;
      kind: string;
      status: string;
      approver_id: string | null;
      team_id: string;
      requested_by: string;
      message: string;
      team: { name: string } | null;
    }>();
  return data && data.kind === "cross_team" && data.status === "pending" ? data : null;
}

function canAnswerRequest(
  actor: CurrentEmployee,
  request: { approver_id: string | null; team_id: string },
) {
  return (
    request.approver_id === actor.id ||
    actor.leadTeamIds.includes(request.team_id) ||
    (hasCompanyView(actor) && (actor.accessLevel === "MANAGER" || isTopLevel(actor)))
  );
}

/** "Create task from this request". */
export async function acceptRequest(
  actor: CurrentEmployee,
  approvalId: string,
  task: z.input<typeof newTaskInput>,
): Promise<TaskResult> {
  const db = createServiceClient(actor.id);
  const request = await loadRequest(db, approvalId);
  if (!request) return { ok: false, error: "notFound" };
  if (!canAnswerRequest(actor, request)) return { ok: false, error: "notAllowed" };

  // Claim it first (only while still pending), like decideMoreTime: a double tap, or
  // the HOD and the Manager answering at the same moment, made two tasks before.
  const { data: claimed } = await db
    .from("approvals")
    .update({ status: "approved", decided_by: actor.id, decided_at: new Date().toISOString() })
    .eq("id", approvalId)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) return { ok: false, error: "notFound" };

  const created = await createTask(actor, task, {
    source: "message",
    sourceRef: { approval_id: approvalId },
  });
  if (!created.ok) {
    // The task could not be made (e.g. a bad date): give the request back.
    await db
      .from("approvals")
      .update({ status: "pending", decided_by: null, decided_at: null })
      .eq("id", approvalId);
    return created;
  }
  await db.from("approvals").update({ created_task_id: created.id }).eq("id", approvalId);
  await notify(db, actor.id, [
    {
      to: request.requested_by,
      kind: "request_accepted",
      link: taskLink(created.id!),
      params: { from: actor.name, team: request.team?.name ?? "", task: task.title ?? "" },
    },
  ]);
  return created;
}

export async function declineRequest(
  actor: CurrentEmployee,
  approvalId: string,
  note: string,
): Promise<ChatResult> {
  if (!note.trim()) return { ok: false, error: "reasonRequired" };
  const db = createServiceClient(actor.id);
  const request = await loadRequest(db, approvalId);
  if (!request) return { ok: false, error: "notFound" };
  if (!canAnswerRequest(actor, request)) return { ok: false, error: "notAllowed" };
  const { data: declined, error } = await db
    .from("approvals")
    .update({
      status: "declined",
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
      decision_note: note.trim().slice(0, 1000),
    })
    .eq("id", approvalId)
    .eq("status", "pending") // never flip one already accepted (its task exists)
    .select("id");
  if (error) return fail("decline request", error.message);
  if (!declined?.length) return { ok: false, error: "notFound" };
  await notify(db, actor.id, [
    {
      to: request.requested_by,
      kind: "request_declined",
      link: "/messages",
      params: {
        from: actor.name,
        team: request.team?.name ?? "",
        text: request.message,
        note: note.trim(),
      },
    },
  ]);
  return { ok: true };
}

function fail(what: string, message?: string): { ok: false; error: ChatError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
