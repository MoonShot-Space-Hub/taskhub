import "server-only";
import { createSessionClient } from "@/lib/supabase/server";
import { MIN_QUERY, cleanQuery, likePattern, taskCodeOf } from "@/lib/search";
import type { TaskStatus } from "@/lib/tasks/model";
import { loadDirectory } from "./directory";
import { loadMyConversations } from "./message-queries";

/**
 * Search everything one person may see (Ctrl + K). Every read goes through their own
 * session, so Row Level Security decides: nobody finds a task, chat, note or SOP they
 * could not open anyway.
 */

export type SearchHit =
  | { kind: "task"; id: string; title: string; code: string; status: TaskStatus }
  | { kind: "person"; id: string; title: string; team: string }
  | { kind: "chat"; id: string; title: string }
  | { kind: "message"; id: string; conversationId: string; title: string; chat: string }
  | { kind: "note"; id: string; title: string }
  | { kind: "sop"; id: string; title: string };

const EACH = 6;

export async function searchEverything(raw: string, meId: string): Promise<SearchHit[]> {
  const q = cleanQuery(raw);
  if (q.length < MIN_QUERY) return [];
  const like = likePattern(q);
  const code = taskCodeOf(q);
  const supabase = await createSessionClient();

  const [tasks, directory, chats, messages, notes, sops] = await Promise.all([
    code
      ? supabase.from("tasks").select("id, title, code, status").eq("code", code).limit(1)
      : supabase
          .from("tasks")
          .select("id, title, code, status")
          .ilike("title", like)
          .order("updated_at", { ascending: false })
          .limit(EACH),
    loadDirectory(),
    loadMyConversations(),
    supabase.rpc("search_my_messages", { p_query: q }),
    supabase
      .from("notes")
      .select("id, title")
      .is("archived_at", null)
      .ilike("title", like)
      .order("updated_at", { ascending: false })
      .limit(EACH),
    supabase
      .from("sops")
      .select("id, title")
      .is("archived_at", null)
      .ilike("title", like)
      .order("title")
      .limit(EACH),
  ]);

  const needle = q.toLowerCase();
  const people = new Map(directory.people.map((p) => [p.id, p.name]));
  const teams = new Map(directory.teams.map((t) => [t.id, t.name]));
  const chatTitle = (c: (typeof chats)[number]) =>
    c.kind === "dm"
      ? (people.get(c.otherEmployeeId ?? "") ?? c.title)
      : c.kind === "team"
        ? (teams.get(c.teamId ?? "") ?? c.title)
        : c.title;
  const chatNames = new Map(chats.map((c) => [c.id, chatTitle(c)]));

  return [
    ...(tasks.data ?? []).map((t): SearchHit => ({
      kind: "task",
      id: t.id as string,
      title: t.title as string,
      code: t.code as string,
      status: t.status as TaskStatus,
    })),
    ...directory.people
      .filter((p) => p.active && !p.isHidden && p.id !== meId)
      .filter((p) => p.name.toLowerCase().includes(needle))
      .slice(0, EACH)
      .map((p): SearchHit => ({
        kind: "person",
        id: p.id,
        title: p.name,
        team: teams.get(p.mainTeamId ?? "") ?? "",
      })),
    ...chats
      .filter((c) => c.kind !== "dm" && chatTitle(c).toLowerCase().includes(needle))
      .slice(0, EACH)
      .map((c): SearchHit => ({ kind: "chat", id: c.id, title: chatTitle(c) })),
    ...((messages.data ?? []) as { id: string; conversation_id: string; body: string }[])
      .slice(0, EACH)
      .map((m): SearchHit => ({
        kind: "message",
        id: m.id,
        conversationId: m.conversation_id,
        title: m.body,
        chat: chatNames.get(m.conversation_id) ?? "",
      })),
    ...(notes.data ?? []).map((n): SearchHit => ({
      kind: "note",
      id: n.id as string,
      title: (n.title as string) || "—",
    })),
    ...(sops.data ?? []).map((s): SearchHit => ({
      kind: "sop",
      id: s.id as string,
      title: s.title as string,
    })),
  ];
}
