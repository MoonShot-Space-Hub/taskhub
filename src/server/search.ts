import "server-only";
import { canSeeToolsList, type Person } from "@/lib/permissions";
import { createSessionClient } from "@/lib/supabase/server";
import {
  MIN_QUERY,
  SEARCH_FILTERS,
  cleanQuery,
  likePattern,
  perKind,
  taskCodeOf,
  type HitKind,
  type SearchFilter,
} from "@/lib/search";
import type { TaskStatus } from "@/lib/tasks/model";
import { loadDirectory } from "./directory";
import { loadMyConversations } from "./message-queries";
import { loadToolsTeamId } from "./tool-queries";

/**
 * Search everything one person may see (Ctrl + K): tasks, projects with their tasks and
 * sub tasks, people, chats, docs, SOPs, notes, tracker items and tools. Every read goes
 * through their own session, so Row Level Security decides: nobody finds anything they
 * could not open anyway.
 */

export type SearchHit =
  | { kind: "task"; id: string; title: string; code: string; status: TaskStatus }
  | {
      kind: "subtask";
      id: string;
      title: string;
      code: string;
      status: TaskStatus;
      /** "Project › Task" it hangs under. */
      path: string;
    }
  | { kind: "project"; id: string; title: string; status: TaskStatus; teamSlug: string }
  | {
      kind: "projectTask";
      id: string;
      title: string;
      status: TaskStatus;
      projectId: string;
      project: string;
      teamSlug: string;
    }
  | { kind: "person"; id: string; title: string; team: string }
  | { kind: "chat"; id: string; title: string }
  | { kind: "message"; id: string; conversationId: string; title: string; chat: string }
  | { kind: "doc"; id: string; title: string }
  | { kind: "sop"; id: string; title: string }
  | { kind: "note"; id: string; title: string }
  | { kind: "trackerItem"; id: string; title: string; tracker: string; slug: string }
  | { kind: "tool"; id: string; title: string; team: string };

const none = Promise.resolve({ data: [] as Record<string, unknown>[] });
type Row = Record<string, unknown>;
type Joined = { id?: string; name?: string; title?: string; team_id?: string | null } | null;

export async function searchEverything(
  raw: string,
  me: Pick<Person, "id" | "active" | "accessLevel" | "isHidden" | "teamIds" | "leadTeamIds">,
  filter: SearchFilter = "all",
): Promise<SearchHit[]> {
  const q = cleanQuery(raw);
  if (q.length < MIN_QUERY) return [];
  const like = likePattern(q);
  const code = taskCodeOf(q);
  const each = perKind(filter);
  const kinds = new Set<HitKind>(SEARCH_FILTERS[filter]);
  const want = (...k: HitKind[]) => k.some((x) => kinds.has(x));
  const supabase = await createSessionClient();
  // Tools & Credentials is for keepers, HR Admins and HODs now (owner, 2026-11-24):
  // don't surface a result a plain Employee could not open.
  const wantTool = want("tool") && canSeeToolsList(me, await loadToolsTeamId());

  const [tasks, projects, projectTasks, docs, sops, notes, items, tools, messages] =
    await Promise.all([
      want("task", "subtask")
        ? (code
            ? supabase
                .from("tasks")
                .select(
                  "id, title, code, status, project_task_id, pt:project_tasks(title, project:projects(name))",
                )
                .eq("code", code)
                .limit(1)
            : supabase
                .from("tasks")
                .select(
                  "id, title, code, status, project_task_id, pt:project_tasks(title, project:projects(name))",
                )
                .ilike("title", like)
                .order("updated_at", { ascending: false })
                .limit(each * 2)
          ).then((r) => ({ data: (r.data ?? []) as Row[] }))
        : none,
      want("project")
        ? supabase
            .from("projects")
            .select("id, name, status, team_id")
            .is("archived_at", null)
            .ilike("name", like)
            .order("updated_at", { ascending: false })
            .limit(each)
        : none,
      want("projectTask")
        ? supabase
            .from("project_tasks")
            .select("id, title, status, project:projects(id, name, team_id)")
            .is("archived_at", null)
            .ilike("title", like)
            .order("updated_at", { ascending: false })
            .limit(each)
        : none,
      want("doc")
        ? supabase
            .from("docs")
            .select("id, title")
            .is("archived_at", null)
            .ilike("title", like)
            .order("updated_at", { ascending: false })
            .limit(each)
        : none,
      want("sop")
        ? supabase
            .from("sops")
            .select("id, title")
            .is("archived_at", null)
            .ilike("title", like)
            .order("title")
            .limit(each)
        : none,
      want("note")
        ? supabase
            .from("notes")
            .select("id, title")
            .eq("is_folder", false) // a folder isn't a note to open this way
            .is("archived_at", null)
            .ilike("title", like)
            .order("updated_at", { ascending: false })
            .limit(each)
        : none,
      want("trackerItem")
        ? supabase
            .from("tracker_items")
            .select("id, title, tracker:trackers(slug, name)")
            .is("archived_at", null)
            .ilike("title", like)
            .order("updated_at", { ascending: false })
            .limit(each)
        : none,
      wantTool
        ? supabase
            .from("tools")
            .select("id, name, team_id")
            .neq("status", "archived")
            .ilike("name", like)
            .order("name")
            .limit(each)
        : none,
      want("message") ? supabase.rpc("search_my_messages", { p_query: q }) : none,
    ]);

  const needPeople = want("person", "chat", "message", "project", "projectTask") || wantTool;
  const [directory, chats] = await Promise.all([
    needPeople ? loadDirectory() : Promise.resolve({ people: [], teams: [] }),
    want("chat", "message") ? loadMyConversations() : Promise.resolve([]),
  ]);

  const needle = q.toLowerCase();
  const people = new Map(directory.people.map((p) => [p.id, p.name]));
  const teams = new Map(directory.teams.map((t) => [t.id, t]));
  const slugOf = (teamId: unknown) => teams.get((teamId as string) ?? "")?.slug ?? "";
  const chatTitle = (c: (typeof chats)[number]) =>
    c.kind === "dm"
      ? (people.get(c.otherEmployeeId ?? "") ?? c.title)
      : c.kind === "team"
        ? (teams.get(c.teamId ?? "")?.name ?? c.title)
        : c.title;
  const chatNames = new Map(chats.map((c) => [c.id, chatTitle(c)]));

  const taskRows = (tasks.data ?? []) as Row[];
  const plain = taskRows.filter((t) => !t.project_task_id);
  const subs = taskRows.filter((t) => t.project_task_id);

  const hits: SearchHit[] = [
    ...(kinds.has("task") ? plain : []).slice(0, each).map((t): SearchHit => ({
      kind: "task",
      id: t.id as string,
      title: t.title as string,
      code: t.code as string,
      status: t.status as TaskStatus,
    })),
    ...(projects.data ?? []).map((p): SearchHit => ({
      kind: "project",
      id: p.id as string,
      title: p.name as string,
      status: p.status as TaskStatus,
      teamSlug: slugOf(p.team_id),
    })),
    ...(projectTasks.data ?? []).map((x): SearchHit => {
      const project = x.project as Joined;
      return {
        kind: "projectTask",
        id: x.id as string,
        title: x.title as string,
        status: x.status as TaskStatus,
        projectId: project?.id ?? "",
        project: project?.name ?? "",
        teamSlug: slugOf(project?.team_id),
      };
    }),
    ...(kinds.has("subtask") ? subs : []).slice(0, each).map((t): SearchHit => {
      const pt = t.pt as (Joined & { project?: Joined }) | null;
      return {
        kind: "subtask",
        id: t.id as string,
        title: t.title as string,
        code: t.code as string,
        status: t.status as TaskStatus,
        path: [pt?.project?.name, pt?.title].filter(Boolean).join(" › "),
      };
    }),
    ...(kinds.has("person") ? directory.people : [])
      .filter((p) => p.active && !p.isHidden && p.id !== me.id)
      .filter((p) => p.name.toLowerCase().includes(needle))
      .slice(0, each)
      .map((p): SearchHit => ({
        kind: "person",
        id: p.id,
        title: p.name,
        team: teams.get(p.mainTeamId ?? "")?.name ?? "",
      })),
    ...(kinds.has("chat") ? chats : [])
      .filter((c) => c.kind !== "dm" && chatTitle(c).toLowerCase().includes(needle))
      .slice(0, each)
      .map((c): SearchHit => ({ kind: "chat", id: c.id, title: chatTitle(c) })),
    ...((messages.data ?? []) as { id: string; conversation_id: string; body: string }[])
      .slice(0, each)
      .map((m): SearchHit => ({
        kind: "message",
        id: m.id,
        conversationId: m.conversation_id,
        title: m.body,
        chat: chatNames.get(m.conversation_id) ?? "",
      })),
    ...(docs.data ?? []).map((d): SearchHit => ({
      kind: "doc",
      id: d.id as string,
      title: d.title as string,
    })),
    ...(sops.data ?? []).map((s): SearchHit => ({
      kind: "sop",
      id: s.id as string,
      title: s.title as string,
    })),
    ...(notes.data ?? []).map((n): SearchHit => ({
      kind: "note",
      id: n.id as string,
      title: (n.title as string) || "—",
    })),
    ...(items.data ?? []).map((i): SearchHit => {
      const tracker = i.tracker as { slug?: string; name?: string } | null;
      return {
        kind: "trackerItem",
        id: i.id as string,
        title: i.title as string,
        tracker: tracker?.name ?? "",
        slug: tracker?.slug ?? "",
      };
    }),
    ...(tools.data ?? []).map((x): SearchHit => ({
      kind: "tool",
      id: x.id as string,
      title: x.name as string,
      team: teams.get((x.team_id as string) ?? "")?.name ?? "",
    })),
  ];
  return hits;
}
