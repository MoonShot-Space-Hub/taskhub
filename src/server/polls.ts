import "server-only";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { mayPostAnnouncement } from "./announcements";
import { adminsOnlyBlocks } from "./groups";
import { alertChat, markRead, type ChatError } from "./messages";

/** A quick vote inside a chat, like WhatsApp's poll. */

export type PollResult = { ok: true; id?: string } | { ok: false; error: ChatError };

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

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

function fail(what: string, message?: string): { ok: false; error: ChatError } {
  if (message) console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

/** A poll's own message carries the question as its body, so it shows everywhere a
 * message does (the timeline, search, "Load earlier") without a second copy of it. */
export async function createPoll(
  actor: CurrentEmployee,
  conversationId: string,
  question: string,
  options: string[],
  multiple: boolean,
): Promise<PollResult> {
  const q = question.trim().slice(0, 300);
  const opts = [...new Set(options.map((o) => o.trim().slice(0, 120)).filter(Boolean))].slice(
    0,
    MAX_OPTIONS,
  );
  if (!q || opts.length < MIN_OPTIONS) return { ok: false, error: "emptyMessage" };
  if (!z.uuid().safeParse(conversationId).success) return { ok: false, error: "notFound" };

  const db = createServiceClient(actor.id);
  const { data: conversation } = await db
    .from("conversations")
    .select("id, kind")
    .eq("id", conversationId)
    .maybeSingle<{ id: string; kind: string }>();
  if (!conversation || !(await isMember(db, conversationId, actor.id))) {
    return { ok: false, error: "notFound" };
  }
  if (
    (conversation.kind === "announcement" && !(await mayPostAnnouncement(db, actor))) ||
    (await adminsOnlyBlocks(actor, conversationId))
  ) {
    return { ok: false, error: "notAllowed" };
  }

  const { data: message, error: messageError } = await db
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: actor.id, body: q, kind: "poll" })
    .select("id")
    .single<{ id: string }>();
  if (messageError || !message) return fail("create poll message", messageError?.message);

  const { data: poll, error: pollError } = await db
    .from("polls")
    .insert({
      message_id: message.id,
      conversation_id: conversationId,
      multiple,
      created_by: actor.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (pollError || !poll) return fail("create poll", pollError?.message);

  const { error: optionsError } = await db
    .from("poll_options")
    .insert(opts.map((text, position) => ({ poll_id: poll.id, text, position })));
  if (optionsError) return fail("add poll options", optionsError.message);

  await markRead(actor, conversationId);
  const { data: memberRows } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  const memberIds = (memberRows ?? []).map((m) => m.employee_id as string);
  await alertChat(actor, conversation.kind, conversationId, `📊 ${q}`, memberIds, [], null);

  return { ok: true, id: message.id };
}

/** Vote for an option (or tap again to take it back). Single-choice polls drop any
 * other vote I had first; multi-choice polls let me hold several at once. */
export async function votePoll(
  actor: CurrentEmployee,
  pollId: string,
  optionId: string,
): Promise<PollResult> {
  if (!z.uuid().safeParse(pollId).success || !z.uuid().safeParse(optionId).success) {
    return { ok: false, error: "notFound" };
  }
  const db = createServiceClient(actor.id);
  const { data: poll } = await db
    .from("polls")
    .select("id, conversation_id, multiple")
    .eq("id", pollId)
    .maybeSingle<{ id: string; conversation_id: string; multiple: boolean }>();
  if (!poll || !(await isMember(db, poll.conversation_id, actor.id))) {
    return { ok: false, error: "notFound" };
  }
  const { data: option } = await db
    .from("poll_options")
    .select("id")
    .eq("id", optionId)
    .eq("poll_id", pollId)
    .maybeSingle();
  if (!option) return { ok: false, error: "notFound" };

  const key = { poll_id: pollId, option_id: optionId, employee_id: actor.id };
  const { data: existing } = await db
    .from("poll_votes")
    .select("removed_at")
    .match(key)
    .maybeSingle<{ removed_at: string | null }>();

  if (existing) {
    const { error } = await db
      .from("poll_votes")
      .update({ removed_at: existing.removed_at ? null : new Date().toISOString() })
      .match(key);
    if (error) return fail("change vote", error.message);
    return { ok: true };
  }

  if (!poll.multiple) {
    // Single-choice: picking a new option takes back any other vote I had here.
    await db
      .from("poll_votes")
      .update({ removed_at: new Date().toISOString() })
      .eq("poll_id", pollId)
      .eq("employee_id", actor.id)
      .is("removed_at", null);
  }
  const { error } = await db.from("poll_votes").insert(key);
  if (error) return fail("vote", error.message);
  return { ok: true };
}
