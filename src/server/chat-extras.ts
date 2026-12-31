import "server-only";
import { mayPostAnnouncement } from "./announcements";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { canPostInChat, recordChatFile } from "./chat-files";
import { removeFiles } from "./storage";
import { loadGroup } from "./groups";
import { sendMessage, type ChatResult } from "./messages";

/** WhatsApp extras: forward, star, edit, hide for me, mute, archive, group photo, search, media. */

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();
export const EDIT_MINUTES = 60;

async function membership(db: Db, conversationId: string, employeeId: string) {
  const { data } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .eq("employee_id", employeeId)
    .is("left_at", null)
    .maybeSingle();
  return Boolean(data);
}

async function loadMessage(db: Db, messageId: string) {
  if (!uuid.safeParse(messageId).success) return null;
  const { data } = await db
    .from("messages")
    .select("id, conversation_id, sender_id, body, kind, file_id, created_at")
    .eq("id", messageId)
    .maybeSingle<{
      id: string;
      conversation_id: string;
      sender_id: string | null;
      body: string;
      kind: string;
      file_id: string | null;
      created_at: string;
    }>();
  return data;
}

async function latestBody(db: Db, messageId: string, original: string) {
  const { data } = await db
    .from("message_edits")
    .select("body")
    .eq("message_id", messageId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<{ body: string }>();
  return data?.body ?? original;
}

/** Forward a message (text and / or its file) to up to 10 chats I am in. */
export async function forwardMessage(
  actor: CurrentEmployee,
  messageId: string,
  targetIds: string[],
): Promise<ChatResult> {
  const db = createServiceClient(actor.id);
  const message = await loadMessage(db, messageId);
  if (!message || message.kind === "system") return { ok: false, error: "notFound" };
  if (!(await membership(db, message.conversation_id, actor.id)))
    return { ok: false, error: "notFound" };

  const body = await latestBody(db, message.id, message.body);
  const { data: file } = message.file_id
    ? await db
        .from("files")
        .select("provider, storage_path, name, mime, size")
        .eq("id", message.file_id)
        .maybeSingle<{
          provider: string;
          storage_path: string;
          name: string;
          mime: string;
          size: number;
        }>()
    : { data: null };

  const targets = [...new Set(targetIds.filter((id) => uuid.safeParse(id).success))].slice(0, 10);
  if (targets.length === 0) return { ok: false, error: "generic" };
  for (const target of targets) {
    if (!(await canPostInChat(actor, target))) return { ok: false, error: "notAllowed" };
    let fileId: string | null = null;
    if (file) {
      // The same stored file, made visible to the new chat.
      const { data } = await db
        .from("files")
        .insert({
          provider: file.provider,
          storage_path: file.storage_path,
          name: file.name,
          mime: file.mime,
          size: file.size,
          uploaded_by: actor.id,
          visibility: "conversation",
          conversation_id: target,
        })
        .select("id")
        .single<{ id: string }>();
      fileId = data?.id ?? null;
    }
    const result = await sendMessage(actor, target, body, { fileId, forwarded: true });
    if (!result.ok) return result;
  }
  return { ok: true };
}

export async function toggleStar(actor: CurrentEmployee, messageId: string): Promise<ChatResult> {
  const db = createServiceClient(actor.id);
  const message = await loadMessage(db, messageId);
  if (!message || !(await membership(db, message.conversation_id, actor.id))) {
    return { ok: false, error: "notFound" };
  }
  const key = { message_id: messageId, employee_id: actor.id };
  const { data: existing } = await db
    .from("message_stars")
    .select("removed_at")
    .match(key)
    .maybeSingle<{ removed_at: string | null }>();
  const { error } = existing
    ? await db
        .from("message_stars")
        .update({ removed_at: existing.removed_at ? null : new Date().toISOString() })
        .match(key)
    : await db.from("message_stars").insert(key);
  return error ? { ok: false, error: "generic" } : { ok: true };
}

/** My own text message, within 1 hour. The original stays in the records. */
export async function editMessage(
  actor: CurrentEmployee,
  messageId: string,
  body: string,
): Promise<ChatResult> {
  const text = body.trim().slice(0, 10_000);
  if (!text) return { ok: false, error: "emptyMessage" };
  const db = createServiceClient(actor.id);
  const message = await loadMessage(db, messageId);
  if (!message || message.sender_id !== actor.id || message.kind !== "text")
    return { ok: false, error: "notAllowed" };
  if (Date.now() - new Date(message.created_at).getTime() > EDIT_MINUTES * 60_000) {
    return { ok: false, error: "notAllowed" };
  }
  const { error } = await db
    .from("message_edits")
    .insert({ message_id: messageId, body: text, edited_by: actor.id });
  return error ? { ok: false, error: "generic" } : { ok: true };
}

/**
 * "Delete for everyone", like WhatsApp: only my own messages. It stays in its place as
 * "This message was deleted" for everyone. No copy of the text is kept, not even for the
 * Super Admin (owner, 2026-12-15); an attached file stays in storage (migration 9600).
 */
export async function deleteForEveryone(
  actor: CurrentEmployee,
  messageId: string,
): Promise<ChatResult> {
  const db = createServiceClient(actor.id);
  const message = await loadMessage(db, messageId);
  if (!message || message.sender_id !== actor.id || message.kind !== "text") {
    return { ok: false, error: "notAllowed" };
  }
  const { data, error } = await db.rpc("delete_my_message", {
    p_message: messageId,
    p_actor: actor.id,
  });
  if (error) {
    console.error("Could not delete message:", error.message);
    return { ok: false, error: "generic" };
  }
  const paths = ((data ?? []) as (string | Record<string, string>)[])
    .map((r) => (typeof r === "string" ? r : Object.values(r)[0]))
    .filter((p): p is string => Boolean(p));
  if (paths.length) {
    const { error: storageError } = await removeFiles(db, paths);
    if (storageError) console.error("Could not remove stored files:", storageError);
  }
  return { ok: true };
}

/** "Delete for me": hides any message only for me. */
export async function hideForMe(actor: CurrentEmployee, messageId: string): Promise<ChatResult> {
  const db = createServiceClient(actor.id);
  const message = await loadMessage(db, messageId);
  if (!message || !(await membership(db, message.conversation_id, actor.id))) {
    return { ok: false, error: "notFound" };
  }
  const { error } = await db
    .from("message_hidden")
    .upsert(
      { message_id: messageId, employee_id: actor.id },
      { onConflict: "message_id,employee_id", ignoreDuplicates: true },
    );
  return error ? { ok: false, error: "generic" } : { ok: true };
}

const MUTE_FOR = {
  "8h": 8 * 3600_000,
  week: 7 * 86_400_000,
  always: 100 * 365 * 86_400_000,
} as const;

export async function setMuted(
  actor: CurrentEmployee,
  conversationId: string,
  mute: keyof typeof MUTE_FOR | null,
): Promise<ChatResult> {
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "notFound" };
  const until = mute ? new Date(Date.now() + MUTE_FOR[mute]).toISOString() : null;
  const { data } = await createServiceClient(actor.id)
    .from("conversation_members")
    .update({ muted_until: until })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .is("left_at", null)
    .select("employee_id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** "Mark as unread" (or read again) for myself — a reminder dot in my chat list. */
export async function setMarkedUnread(
  actor: CurrentEmployee,
  conversationId: string,
  on: boolean,
): Promise<ChatResult> {
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "notFound" };
  const { data } = await createServiceClient(actor.id)
    .from("conversation_members")
    .update({ marked_unread_at: on ? new Date().toISOString() : null })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .is("left_at", null)
    .select("employee_id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

export async function setArchived(
  actor: CurrentEmployee,
  conversationId: string,
  on: boolean,
): Promise<ChatResult> {
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "notFound" };
  if (on && (await isAnnouncements(conversationId))) return { ok: false, error: "notAllowed" };
  const { data } = await createServiceClient(actor.id)
    .from("conversation_members")
    .update({ archived_at: on ? new Date().toISOString() : null })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .is("left_at", null)
    .select("employee_id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/**
 * "Delete chat" (only from Archived, like the owner asked): the chat leaves my list and
 * its messages so far are hidden for me. Nothing is deleted; others still see
 * everything, and a new message brings the chat back with only the new messages.
 */
export async function deleteChatForMe(
  actor: CurrentEmployee,
  conversationId: string,
): Promise<ChatResult> {
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "notFound" };
  if (await isAnnouncements(conversationId)) return { ok: false, error: "notAllowed" };
  const now = new Date().toISOString();
  const { data } = await createServiceClient(actor.id)
    .from("conversation_members")
    .update({ cleared_at: now, last_read_at: now, archived_at: null, pinned_at: null })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id)
    .is("left_at", null)
    .not("archived_at", "is", null) // only archived chats
    .select("employee_id");
  return data?.length ? { ok: true } : { ok: false, error: "notAllowed" };
}

/** "MV announcements" always stays in everyone's chat list (no archive / delete). */
async function isAnnouncements(conversationId: string): Promise<boolean> {
  const { data } = await createServiceClient(null)
    .from("conversations")
    .select("kind")
    .eq("id", conversationId)
    .maybeSingle<{ kind: string }>();
  return data?.kind === "announcement";
}

/** Group photo: whoever may rename the group. The photo is an uploaded chat file. */
export async function setGroupPhoto(
  actor: CurrentEmployee,
  conversationId: string,
  file: unknown,
): Promise<ChatResult> {
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  const teamOrHods = group.facts.kind === "team" || group.facts.systemKey;
  const allowed = group.powers.rename || (teamOrHods && group.powers.manageMembers);
  if (
    !allowed ||
    (group.facts.kind === "announcement" && !(await mayPostAnnouncement(db, actor)))
  ) {
    return { ok: false, error: "notAllowed" };
  }
  const fileId = await recordChatFile(actor, conversationId, file);
  if (!fileId) return { ok: false, error: "generic" };
  const { error } = await db
    .from("conversations")
    .update({ photo_file_id: fileId })
    .eq("id", conversationId);
  return error ? { ok: false, error: "generic" } : { ok: true };
}

// ---------------------------------------------------------------------------
// Reads (session, Row Level Security)
// ---------------------------------------------------------------------------

export type SearchHit = {
  id: string;
  conversationId: string;
  body: string;
  senderId: string | null;
  createdAt: string;
};

export async function searchMessages(query: string): Promise<SearchHit[]> {
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return [];
  const supabase = await createSessionClient();
  const { data } = await supabase.rpc("search_my_messages", { p_query: q });
  return (
    (data ?? []) as {
      id: string;
      conversation_id: string;
      body: string;
      sender_id: string | null;
      created_at: string;
    }[]
  ).map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    body: r.body,
    senderId: r.sender_id,
    createdAt: r.created_at,
  }));
}

/** My starred messages, newest first — from every chat, or only one. */
export async function loadStarred(conversationId?: string): Promise<SearchHit[]> {
  const supabase = await createSessionClient();
  let query = supabase
    .from("message_stars")
    .select("created_at, message:messages!inner(id, conversation_id, body, sender_id, created_at)")
    .is("removed_at", null);
  if (conversationId) query = query.eq("message.conversation_id", conversationId);
  const { data } = await query.order("created_at", { ascending: false }).limit(200);
  return (data ?? []).map((r) => {
    const m = r.message as unknown as {
      id: string;
      conversation_id: string;
      body: string;
      sender_id: string | null;
      created_at: string;
    };
    return {
      id: m.id,
      conversationId: m.conversation_id,
      body: m.body,
      senderId: m.sender_id,
      createdAt: m.created_at,
    };
  });
}

export type ChatMedia = {
  files: { id: string; name: string; mime: string; size: number; createdAt: string }[];
  links: { url: string; messageId: string; createdAt: string }[];
};

export type MediaPreview = {
  /** The newest four photos. */
  photos: { id: string; name: string }[];
  photoCount: number;
  /** Photos, files, voice notes and messages with links, together. */
  total: number;
};

/** The chat profile's small media strip: four photos and how much there is in all. */
export async function loadMediaPreview(conversationId: string): Promise<MediaPreview> {
  const supabase = await createSessionClient();
  const [photos, files, links] = await Promise.all([
    supabase
      .from("files")
      .select("id, name", { count: "exact" })
      .eq("conversation_id", conversationId)
      .is("archived_at", null)
      .ilike("mime", "image/%")
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("files")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .is("archived_at", null),
    supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .ilike("body", "%http%"),
  ]);
  return {
    photos: (photos.data ?? []).map((f) => ({ id: f.id as string, name: f.name as string })),
    photoCount: photos.count ?? 0,
    total: (files.count ?? 0) + (links.count ?? 0),
  };
}

/** Have I muted this chat (right now)? */
export async function amIMuted(conversationId: string, myId: string): Promise<boolean> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("conversation_members")
    .select("muted_until")
    .eq("conversation_id", conversationId)
    .eq("employee_id", myId)
    .maybeSingle<{ muted_until: string | null }>();
  return !!data?.muted_until && new Date(data.muted_until).getTime() > Date.now();
}

/** The groups this person and I are both in (RLS shows only groups I am in). */
export async function loadGroupsInCommon(
  personId: string,
): Promise<{ id: string; kind: "group" | "team"; title: string; teamId: string | null }[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("conversation_members")
    .select("conversation:conversations!inner(id, kind, title, team_id)")
    .eq("employee_id", personId)
    .is("left_at", null)
    .is("conversation.archived_at", null)
    .in("conversation.kind", ["group", "team"]);
  return (data ?? []).map((r) => {
    const c = r.conversation as unknown as {
      id: string;
      kind: "group" | "team";
      title: string;
      team_id: string | null;
    };
    return { id: c.id, kind: c.kind, title: c.title, teamId: c.team_id };
  });
}

const MEDIA_PAGE = 1000;
const MEDIA_PAGES = 5;

/** Every file of a chat, newest first (the database hands out 1,000 rows at a time). */
async function allChatFiles(conversationId: string) {
  const supabase = await createSessionClient();
  const rows: { id: string; name: string; mime: string; size: number; created_at: string }[] = [];
  for (let page = 0; page < MEDIA_PAGES; page++) {
    const { data } = await supabase
      .from("files")
      .select("id, name, mime, size, created_at")
      .eq("conversation_id", conversationId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(page * MEDIA_PAGE, (page + 1) * MEDIA_PAGE - 1);
    rows.push(...((data ?? []) as typeof rows));
    if ((data?.length ?? 0) < MEDIA_PAGE) break;
  }
  return rows;
}

/** Photos, documents, voice notes and links shared in a chat (the "View all" page). */
export async function loadChatMedia(conversationId: string): Promise<ChatMedia> {
  const supabase = await createSessionClient();
  const [files, { data: messages }] = await Promise.all([
    allChatFiles(conversationId),
    supabase
      .from("messages")
      .select("id, body, created_at")
      .eq("conversation_id", conversationId)
      .ilike("body", "%http%")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const links: ChatMedia["links"] = [];
  for (const m of messages ?? []) {
    for (const url of (m.body as string).match(/https?:\/\/[^\s<>"]+/g) ?? []) {
      links.push({ url, messageId: m.id as string, createdAt: m.created_at as string });
    }
  }
  return {
    files: files.map((f) => ({
      id: f.id,
      name: f.name,
      mime: f.mime,
      size: Number(f.size),
      createdAt: f.created_at,
    })),
    links: links.slice(0, 200),
  };
}
