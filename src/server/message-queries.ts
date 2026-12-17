import "server-only";
import { getCurrentEmployee } from "@/lib/session";
import type { StatsCardField } from "@/lib/stats";
import { createSessionClient } from "@/lib/supabase/server";

/** Chat reads go through the signed-in person's session (Row Level Security). */

export type ConversationSummary = {
  id: string;
  kind: "dm" | "group" | "team" | "announcement" | "assistant";
  title: string;
  teamId: string | null;
  otherEmployeeId: string | null;
  memberCount: number;
  lastMessageAt: string | null;
  lastBody: string | null;
  lastSenderId: string | null;
  lastFileMime: string | null;
  muted: boolean;
  archived: boolean;
  /** Archived for everyone by a leader (owner, 2026-11-24); I can still see it to restore it. */
  companyArchived: boolean;
  photoFileId: string | null;
  unread: number;
  pinned: boolean;
  /** Everyone else has read the chat up to here (✓✓ blue). */
  othersReadAt: string | null;
  /** Everyone else's own client has received the chat up to here (✓✓ grey). */
  othersDeliveredAt: string | null;
  /** A company channel (a named group, Version 2.13). */
  isChannel: boolean;
  /** I'm no longer a member (left, was removed, or my team changed) — shown read-only
   *  for 48 hours after, then drops off the list on its own. */
  removed: boolean;
  /** `removed` was someone else's doing (an explicit "Remove"), not my own "Leave"
   *  or a silent team-sync change. */
  removedBySomeone: boolean;
  /** I marked it "unread" as a reminder (cleared when I open it). */
  markedUnread: boolean;
};

export async function loadMyConversations(): Promise<ConversationSummary[]> {
  const supabase = await createSessionClient();
  const [{ data, error }, channels, me] = await Promise.all([
    supabase.rpc("my_conversations"),
    supabase.from("conversations").select("id").eq("is_channel", true),
    getCurrentEmployee(),
  ]);
  if (error) throw new Error(error.message);
  const channelIds = new Set((channels.data ?? []).map((c) => c.id as string));
  // The Manager no longer sees "MV announcements" at all (owner, 2026-11-26:
  // "remove msg to malkansview" — the company-wide channel — "keep like msg to hod
  // team"); this only hides it from the list, mayPostAnnouncement is unchanged.
  const rows =
    me.accessLevel === "MANAGER"
      ? (data as Record<string, unknown>[]).filter((r) => r.kind !== "announcement")
      : (data as Record<string, unknown>[]);
  return rows.map((r) => ({
    id: r.id as string,
    kind: r.kind as ConversationSummary["kind"],
    title: r.title as string,
    teamId: r.team_id as string | null,
    otherEmployeeId: r.other_employee_id as string | null,
    memberCount: r.member_count as number,
    lastMessageAt: r.last_message_at as string | null,
    lastBody: r.last_body as string | null,
    lastSenderId: r.last_sender_id as string | null,
    lastFileMime: r.last_file_mime as string | null,
    muted: Boolean(r.muted),
    archived: Boolean(r.archived),
    companyArchived: Boolean(r.company_archived),
    photoFileId: r.photo_file_id as string | null,
    unread: r.unread as number,
    pinned: Boolean(r.pinned),
    othersReadAt: r.others_read_at as string | null,
    othersDeliveredAt: r.others_delivered_at as string | null,
    isChannel: channelIds.has(r.id as string),
    removed: Boolean(r.removed),
    removedBySomeone: Boolean(r.removed_by_someone),
    markedUnread: Boolean(r.marked_unread),
  }));
}

// Deliberately not wrapped in React's `cache()` (PR-09, 2026-12-03 — see
// src/lib/session.ts for the fix this mirrors): the result is per-person (my own
// unread count), and cache()'s memoization isn't reliably scoped to just one request
// on a Cloudflare Workers isolate serving more than one at once.
export const loadUnreadCount = loadUnreadCountOnce;

async function loadUnreadCountOnce(): Promise<number> {
  const supabase = await createSessionClient();
  const { data } = await supabase.rpc("my_unread_count");
  return (data as number | null) ?? 0;
}

export type Reaction = { emoji: string; by: string[] };

export type ChatFile = { id: string; name: string; mime: string; size: number };

export type PollOption = { id: string; text: string; votes: number; mine: boolean };
export type PollData = {
  id: string;
  multiple: boolean;
  options: PollOption[];
  totalVoters: number;
};

export type StatsCardData = {
  reportingDate: string;
  campaign: string;
  isCorrection: boolean;
  values: StatsCardField[];
  /** "" on a card posted before the template had its own name. */
  templateName: string;
  teamName: string;
};

export type ChatMessage = {
  file: ChatFile | null;
  id: string;
  senderId: string | null;
  body: string;
  kind: string;
  createdAt: string;
  replyTo: string | null;
  mentions: string[];
  reactions: Reaction[];
  edited?: boolean;
  starred?: boolean;
  forwarded?: boolean;
  /** "This message was deleted" (by its sender). */
  deleted?: boolean;
  /** Only on a poll message (kind === "poll"); the question is the message's own body. */
  poll?: PollData | null;
  /** Only on a stats message (kind === "stats"): a frozen snapshot of what was
   * submitted or corrected, for MV Stats (Messages → Submit Stats). */
  stats?: StatsCardData | null;
};

/** Groups live reactions per emoji, in a fixed order. */
export function groupReactions(rows: { emoji: string; employee_id: string }[]): Reaction[] {
  const order = ["👍", "✅", "🙏", "❤️", "😂"];
  return order
    .map((emoji) => ({
      emoji,
      by: rows.filter((r) => r.emoji === emoji).map((r) => r.employee_id),
    }))
    .filter((r) => r.by.length > 0);
}

/** How many messages one page holds (opening a chat, or "Load earlier messages"). */
export const MESSAGE_PAGE = 100;

type DbMessageRow = {
  id: string;
  sender_id: string | null;
  body: string;
  kind: string;
  created_at: string;
  reply_to: string | null;
  mentions: string[] | null;
  forwarded: boolean;
  deleted_at: string | null;
  file: ChatFile | null;
};

type SessionDb = Awaited<ReturnType<typeof createSessionClient>>;

/** Poll results for a page's poll messages: options, vote counts, and my own vote(s). */
async function loadPolls(
  db: SessionDb,
  messageIds: string[],
  myEmployeeId: string | undefined,
): Promise<Map<string, PollData>> {
  const { data: polls } = await db
    .from("polls")
    .select("id, message_id, multiple")
    .in("message_id", messageIds);
  const pollRows = (polls ?? []) as { id: string; message_id: string; multiple: boolean }[];
  if (pollRows.length === 0) return new Map();
  const pollIds = pollRows.map((p) => p.id);

  const [{ data: optionRows }, { data: voteRows }] = await Promise.all([
    db.from("poll_options").select("id, poll_id, text").in("poll_id", pollIds).order("position"),
    db
      .from("poll_votes")
      .select("poll_id, option_id, employee_id")
      .in("poll_id", pollIds)
      .is("removed_at", null),
  ]);
  const options = (optionRows ?? []) as { id: string; poll_id: string; text: string }[];
  const votes = (voteRows ?? []) as { poll_id: string; option_id: string; employee_id: string }[];

  const result = new Map<string, PollData>();
  for (const p of pollRows) {
    const myVotedOptions = new Set(
      votes
        .filter((v) => v.poll_id === p.id && v.employee_id === myEmployeeId)
        .map((v) => v.option_id),
    );
    const totalVoters = new Set(votes.filter((v) => v.poll_id === p.id).map((v) => v.employee_id))
      .size;
    result.set(p.message_id, {
      id: p.id,
      multiple: p.multiple,
      totalVoters,
      options: options
        .filter((o) => o.poll_id === p.id)
        .map((o) => ({
          id: o.id,
          text: o.text,
          votes: votes.filter((v) => v.poll_id === p.id && v.option_id === o.id).length,
          mine: myVotedOptions.has(o.id),
        })),
    });
  }
  return result;
}

/** Stats cards for a page's stats messages: the frozen values shown at submit time. */
async function loadStatsCards(
  db: SessionDb,
  messageIds: string[],
): Promise<Map<string, StatsCardData>> {
  const { data } = await db
    .from("stats_submission_cards")
    .select(
      "message_id, reporting_date, campaign, is_correction, values, template_name, team:teams(name)",
    )
    .in("message_id", messageIds);
  const result = new Map<string, StatsCardData>();
  for (const row of (data ?? []) as {
    message_id: string;
    reporting_date: string;
    campaign: string;
    is_correction: boolean;
    values: StatsCardField[];
    template_name: string | null;
    team: { name: string }[] | { name: string } | null;
  }[]) {
    const team = Array.isArray(row.team) ? row.team[0] : row.team;
    result.set(row.message_id, {
      reportingDate: row.reporting_date,
      campaign: row.campaign,
      isCorrection: row.is_correction,
      values: row.values ?? [],
      templateName: row.template_name ?? "",
      teamName: team?.name ?? "",
    });
  }
  return result;
}

/**
 * One page of a chat, newest first in the database, returned oldest first.
 * `before` = only messages older than this time. `failed` = the read itself failed
 * (shown to the person instead of an empty chat). Messages from before "Delete chat"
 * (cleared_at) are left out for this person.
 */
export async function loadMessagesPage(
  conversationId: string,
  before: string | null = null,
  pageSize: number = MESSAGE_PAGE,
): Promise<{ messages: ChatMessage[]; hasOlder: boolean; failed: boolean }> {
  const supabase = await createSessionClient();
  // Runs every second for an open chat, so it is kept to two trips to the database:
  // the signed token is checked locally (no employee lookup), then "my membership" and
  // the messages are read at the same time, then reactions / edits / stars / hidden.
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return { messages: [], hasOlder: false, failed: true };
  let query = supabase
    .from("messages")
    .select(
      "id, sender_id, body, kind, created_at, reply_to, mentions, forwarded, deleted_at, file:files(id, name, mime, size)",
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(pageSize + 1);
  if (before) query = query.lt("created_at", before);
  const [{ data: mine }, { data, error }] = await Promise.all([
    // PR-09 (AP-007): resolved via current_employee_id() inside the database, not the
    // raw auth session — during Super Admin "Switch View" this correctly returns the
    // person being viewed, not the Super Admin's own row (the earlier `auth_user_id`
    // join couldn't tell them apart). Still one round trip, same as before.
    supabase
      .rpc("my_conversation_membership", { p_conversation_id: conversationId })
      .maybeSingle<{ employee_id: string; cleared_at: string | null }>(),
    query,
  ]);
  if (error) {
    console.error("Could not load messages:", error.message);
    return { messages: [], hasOlder: false, failed: true };
  }
  // "Delete chat": messages from before cleared_at are not shown to me (and are not
  // "older messages" either).
  const cleared = mine?.cleared_at ?? null;
  const myEmployeeId = mine?.employee_id;
  const all = (data ?? []) as unknown as DbMessageRow[];
  const rows = cleared ? all.filter((m) => m.created_at > cleared) : all;
  const hasOlder = all.length > pageSize && rows.length === all.length;
  const page = rows.slice(0, pageSize);

  const ids = page.map((m) => m.id);
  const pollMessageIds = page.filter((m) => m.kind === "poll").map((m) => m.id);
  const statsMessageIds = page.filter((m) => m.kind === "stats").map((m) => m.id);
  const none = { data: [] as Record<string, unknown>[] };
  const [{ data: reactionRows }, { data: edits }, { data: stars }, { data: hidden }] = ids.length
    ? await Promise.all([
        supabase
          .from("message_reactions")
          .select("message_id, employee_id, emoji")
          .in("message_id", ids)
          .is("removed_at", null)
          .order("created_at"),
        supabase
          .from("message_edits")
          .select("message_id, body, id")
          .in("message_id", ids)
          .order("id"),
        supabase
          .from("message_stars")
          .select("message_id")
          .in("message_id", ids)
          .is("removed_at", null),
        supabase.from("message_hidden").select("message_id").in("message_id", ids),
      ])
    : [none, none, none, none];
  const latestEdit = new Map<string, string>();
  for (const e of edits ?? []) latestEdit.set(e.message_id as string, e.body as string);
  const starred = new Set((stars ?? []).map((r) => r.message_id as string));
  const hiddenIds = new Set((hidden ?? []).map((r) => r.message_id as string));
  const reactionsOf = (id: string) =>
    groupReactions(
      ((reactionRows ?? []) as { message_id: string; employee_id: string; emoji: string }[]).filter(
        (r) => r.message_id === id,
      ),
    );
  const pollsByMessage = pollMessageIds.length
    ? await loadPolls(supabase, pollMessageIds, myEmployeeId)
    : new Map<string, PollData>();
  const statsByMessage = statsMessageIds.length
    ? await loadStatsCards(supabase, statsMessageIds)
    : new Map<string, StatsCardData>();

  return {
    hasOlder,
    failed: false,
    messages: page
      .reverse()
      .filter((m) => !hiddenIds.has(m.id))
      .map((m) => ({
        id: m.id,
        senderId: m.sender_id,
        body: latestEdit.get(m.id) ?? m.body,
        edited: latestEdit.has(m.id),
        starred: starred.has(m.id),
        forwarded: m.forwarded,
        deleted: Boolean(m.deleted_at),
        kind: m.kind,
        createdAt: m.created_at,
        replyTo: m.reply_to,
        file: m.file,
        mentions: m.mentions ?? [],
        reactions: reactionsOf(m.id),
        poll: m.kind === "poll" ? (pollsByMessage.get(m.id) ?? null) : undefined,
        stats: m.kind === "stats" ? (statsByMessage.get(m.id) ?? null) : undefined,
      })) satisfies ChatMessage[],
  };
}

type ConversationRow = {
  id: string;
  kind: ConversationSummary["kind"];
  title: string;
  team_id: string | null;
  photo_file_id: string | null;
  admins_only?: boolean;
  pinned_message_id?: string | null;
};

export async function loadConversation(conversationId: string) {
  const supabase = await createSessionClient();
  const [conversation, members, page] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, kind, title, team_id, photo_file_id, admins_only, pinned_message_id")
      .eq("id", conversationId)
      .maybeSingle<ConversationRow>()
      .then((r) =>
        // Before migration 9200 is applied these two columns don't exist yet (42703):
        // open the chat without them rather than failing.
        r.error?.code === "42703"
          ? supabase
              .from("conversations")
              .select("id, kind, title, team_id, photo_file_id")
              .eq("id", conversationId)
              .maybeSingle<ConversationRow>()
          : r,
      ),
    supabase
      .from("conversation_members")
      .select(
        "employee_id, last_read_at, delivered_up_to_at, employee:employees!conversation_members_employee_id_fkey!inner(access_level)",
      )
      .eq("conversation_id", conversationId)
      .is("left_at", null),
    loadMessagesPage(conversationId),
  ]);
  if (!conversation.data) return null;

  return {
    id: conversation.data.id,
    kind: conversation.data.kind,
    title: conversation.data.title,
    teamId: conversation.data.team_id,
    photoFileId: conversation.data.photo_file_id,
    /** "Only admins can send messages" is on. */
    adminsOnly: conversation.data.admins_only ?? false,
    /** The message pinned at the top of the chat, if any. */
    pinnedMessageId: conversation.data.pinned_message_id ?? null,
    memberIds: (members.data ?? []).map((m) => m.employee_id as string),
    /** Super Admins in a group / team group: there to see everything, so ✓✓ doesn't wait for them. */
    tickObserverIds:
      conversation.data.kind === "group" || conversation.data.kind === "team"
        ? (members.data ?? [])
            .filter(
              (m) =>
                (m.employee as unknown as { access_level: string } | null)?.access_level ===
                "SUPER_ADMIN",
            )
            .map((m) => m.employee_id as string)
        : [],
    /** When each member last read this chat (for ✓✓). */
    readAt: Object.fromEntries(
      (members.data ?? []).map((m) => [
        m.employee_id as string,
        (m.last_read_at as string | null) ?? null,
      ]),
    ),
    /** When each member's own client last received this chat, live (for the grey ✓✓). */
    deliveredAt: Object.fromEntries(
      (members.data ?? []).map((m) => [
        m.employee_id as string,
        (m.delivered_up_to_at as string | null) ?? null,
      ]),
    ),
    messages: page.messages,
    hasOlder: page.hasOlder,
    loadFailed: page.failed,
  };
}

/**
 * True if I ever had a row in this conversation, even a past (left/removed) one —
 * used only to tell "you used to be here" (send back to the chat list, no 404) apart
 * from "this never existed for you" (a real 404). Never tells me about anyone else's
 * membership (`"See my own membership row"` RLS only ever returns my own row).
 */
export async function wasEverMember(conversationId: string): Promise<boolean> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .limit(1)
    .maybeSingle();
  return Boolean(data);
}

/** A message quoted from another chat — "Reply privately" from a group, like WhatsApp:
 *  the personal chat's reply points at the group message it answers. */
export type QuotedMessage = {
  id: string;
  conversationId: string;
  chatKind: string;
  chatTitle: string | null;
  chatTeamId: string | null;
  senderId: string | null;
  body: string;
  kind: string;
  createdAt: string;
  deleted: boolean;
  file: ChatFile | null;
};

/**
 * Loads quoted messages by id, through my own session: Row Level Security only
 * returns a message from a chat I'm still in, so a quote can never show me a group
 * message I couldn't open myself (it just shows "older message" instead).
 */
export async function loadQuotedMessages(ids: string[]): Promise<QuotedMessage[]> {
  const wanted = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 50);
  if (wanted.length === 0) return [];
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, body, kind, created_at, deleted_at, file:files(id, name, mime, size), conversation:conversations(kind, title, team_id)",
    )
    .in("id", wanted);
  if (error) {
    console.error("Could not load quoted messages:", error.message);
    return [];
  }
  type Row = {
    id: string;
    conversation_id: string;
    sender_id: string | null;
    body: string;
    kind: string;
    created_at: string;
    deleted_at: string | null;
    file: ChatFile | null;
    conversation: { kind: string; title: string | null; team_id: string | null } | null;
  };
  return ((data ?? []) as unknown as Row[]).map((m) => ({
    id: m.id,
    conversationId: m.conversation_id,
    chatKind: m.conversation?.kind ?? "group",
    chatTitle: m.conversation?.title ?? null,
    chatTeamId: m.conversation?.team_id ?? null,
    senderId: m.sender_id,
    // A deleted message never shows its old words in a quote either.
    body: m.deleted_at ? "" : m.body,
    kind: m.kind,
    createdAt: m.created_at,
    deleted: Boolean(m.deleted_at),
    file: m.deleted_at ? null : m.file,
  }));
}
