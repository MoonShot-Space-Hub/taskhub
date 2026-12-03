import "server-only";
import { cache } from "react";
import { addDays, istDate } from "@/lib/dates";
import { createSessionClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { Label, Priority, TaskKind, TaskRow, TaskStatus } from "@/lib/tasks/model";
import { isAutoTitle, shownTaskTitle } from "@/lib/tasks/project-title";
import type { Repeat } from "@/lib/tasks/repeat";

/** Reads go through the signed-in person's session: Row Level Security decides. */

// The project (and main task) come along so old automatic names can show the project
// instead (shownTaskTitle). Row Level Security may hide them: then the name stays.
export const TASK_COLUMNS =
  "id, code, title, owner_id, created_by, team_id, due_date, priority, status, progress, blocker, done_at, created_at, last_update_at, steps_total, steps_done, repeat, start_date, kind, project_task:project_tasks(title, project:projects(name))";

type DbTask = {
  id: string;
  code: string;
  title: string;
  owner_id: string;
  created_by: string;
  team_id: string;
  due_date: string;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  blocker: string;
  done_at: string | null;
  created_at: string;
  last_update_at: string;
  steps_total: number;
  steps_done: number;
  repeat: Repeat;
  start_date: string | null;
  kind: TaskKind;
  project_task?: { title: string; project: { name: string } | null } | null;
};

export function toTaskRow(r: DbTask): TaskRow {
  return {
    id: r.id,
    code: r.code,
    title: shownTaskTitle(
      r.title,
      r.project_task?.project
        ? { name: r.project_task.project.name, mainTask: r.project_task.title }
        : null,
    ),
    needsName: isAutoTitle(r.title) && !r.project_task?.project,
    ownerId: r.owner_id,
    createdById: r.created_by,
    teamId: r.team_id,
    dueDate: r.due_date,
    priority: r.priority,
    status: r.status,
    progress: r.progress,
    blocker: r.blocker,
    doneAt: r.done_at,
    createdAt: r.created_at,
    lastUpdateAt: r.last_update_at,
    stepsTotal: r.steps_total,
    stepsDone: r.steps_done,
    repeat: r.repeat,
    startDate: r.start_date,
    kind: r.kind,
  };
}

/** One person's tasks finished between two instants (for the calendar). */
export async function loadDoneTasksBetween(
  ownerId: string,
  fromIso: string,
  toIso: string,
): Promise<TaskRow[]> {
  const supabase = await createSessionClient();
  const rows = await fetchAll((from, to) =>
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("owner_id", ownerId)
      .eq("status", "done")
      .gte("done_at", fromIso)
      .lt("done_at", toIso)
      .order("done_at")
      .order("id")
      .range(from, to),
  );
  return (rows as unknown as DbTask[]).map(toTaskRow);
}

/**
 * Labels that can be used (not archived), A → Z.
 *
 * Reviewed during PR-09's cache() concurrency audit (2026-12-03) and deliberately left
 * cached: this list is the same for every signed-in person (not filtered by who is
 * asking), so even if cache()'s cross-request memoization bled between two people's
 * requests on the same Cloudflare Workers isolate, they would just see the same
 * correct list the real asker would have gotten — no leak is possible here.
 */
export const loadLabels = cache(async (): Promise<Label[]> => {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("labels")
    .select("id, name, color")
    .is("archived_at", null)
    .order("name");
  return (data ?? []) as Label[];
});

/**
 * Labels on every task this person may see: task id → label ids. Labels are extra:
 * if they cannot be read, the task list still shows (without them).
 */
export async function loadTaskLabelIds(): Promise<Map<string, string[]>> {
  const supabase = await createSessionClient();
  let rows: unknown[] = [];
  try {
    rows = await fetchAll((from, to) =>
      supabase
        .from("task_labels")
        .select("task_id, label_id")
        .is("removed_at", null)
        .order("id")
        .range(from, to),
    );
  } catch (error) {
    console.error("Could not load task labels:", error);
  }
  const map = new Map<string, string[]>();
  for (const r of rows as { task_id: string; label_id: string }[]) {
    map.set(r.task_id, [...(map.get(r.task_id) ?? []), r.label_id]);
  }
  return map;
}

export type SavedView = { id: string; name: string; query: string };

/** This person's saved views (Row Level Security: own only). */
export async function loadSavedViews(): Promise<SavedView[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("saved_views")
    .select("id, name, query")
    .is("removed_at", null)
    .order("created_at");
  return (data ?? []) as SavedView[];
}

/**
 * Every task the person may see that is still open, or was finished in the last
 * `recentDays` days (enough for "this week vs last week").
 *
 * Deliberately **not** wrapped in React's `cache()` (PR-09, 2026-12-03 — see
 * src/lib/session.ts for the fix this mirrors): which tasks someone "may see" varies
 * hugely by person, and cache()'s memoization isn't reliably scoped to just one
 * request on a Cloudflare Workers isolate serving more than one at once — a leak here
 * would mean one person's full task list being shown to someone else.
 */
export const loadVisibleTasks = loadVisibleTasksOnce;

async function loadVisibleTasksOnce(recentDays = 21): Promise<TaskRow[]> {
  const supabase = await createSessionClient();
  const since = new Date(`${addDays(istDate(), -recentDays)}T00:00:00+05:30`).toISOString();
  const rows = await fetchAll((from, to) =>
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .or(`status.in.(not_started,in_progress,blocked,on_hold),updated_at.gte.${since}`)
      .order("due_date")
      .order("id")
      .range(from, to),
  );
  return (rows as unknown as DbTask[]).map(toTaskRow);
}

export type TaskDetail = {
  task: TaskRow & { details: string; source: string };
  comments: { id: string; authorId: string | null; body: string; createdAt: string }[];
  steps: { id: string; body: string; done: boolean; doneBy: string | null }[];
  history: {
    id: number;
    actorId: string | null;
    actorLabel: string;
    field: string;
    oldValue: string | null;
    newValue: string | null;
    createdAt: string;
  }[];
  pendingMoreTime: { id: string; requestedDueDate: string; message: string } | null;
  labelIds: string[];
  watcherIds: string[];
  files: {
    id: string;
    name: string;
    mime: string;
    size: number;
    addedBy: string;
    createdAt: string;
  }[];
};

export async function loadTaskDetail(taskId: string): Promise<TaskDetail | null> {
  const supabase = await createSessionClient();
  const [task, comments, history, approvals, steps, files, labels, watchers] = await Promise.all([
    supabase
      .from("tasks")
      .select(`${TASK_COLUMNS}, details, source`)
      .eq("id", taskId)
      .maybeSingle<DbTask & { details: string; source: string }>(),
    supabase
      .from("task_comments")
      .select("id, author_id, body, created_at")
      .eq("task_id", taskId)
      .order("created_at"),
    supabase
      .from("task_history")
      .select("id, actor_id, actor_label, field, old_value, new_value, created_at")
      .eq("task_id", taskId)
      .order("id", { ascending: false })
      .limit(200),
    supabase
      .from("approvals")
      .select("id, requested_due_date, message")
      .eq("task_id", taskId)
      .eq("kind", "more_time")
      .eq("status", "pending")
      .maybeSingle(),
    supabase
      .from("task_steps")
      .select("id, body, done_at, done_by")
      .eq("task_id", taskId)
      .is("removed_at", null)
      .order("position")
      .order("created_at"),
    supabase
      .from("task_files")
      .select("added_by, created_at, file:files(id, name, mime, size, archived_at)")
      .eq("task_id", taskId)
      .order("created_at"),
    supabase.from("task_labels").select("label_id").eq("task_id", taskId).is("removed_at", null),
    supabase
      .from("task_watchers")
      .select("employee_id")
      .eq("task_id", taskId)
      .is("removed_at", null)
      .order("created_at"),
  ]);
  if (!task.data) return null;
  type FileRow = {
    added_by: string;
    created_at: string;
    file: {
      id: string;
      name: string;
      mime: string;
      size: number;
      archived_at: string | null;
    } | null;
  };

  return {
    task: { ...toTaskRow(task.data), details: task.data.details, source: task.data.source },
    comments: (comments.data ?? []).map((c) => ({
      id: c.id as string,
      authorId: c.author_id as string | null,
      body: c.body as string,
      createdAt: c.created_at as string,
    })),
    steps: (steps.data ?? []).map((s) => ({
      id: s.id as string,
      body: s.body as string,
      done: s.done_at !== null,
      doneBy: s.done_by as string | null,
    })),
    history: (history.data ?? []).map((h) => ({
      id: h.id as number,
      actorId: h.actor_id as string | null,
      actorLabel: h.actor_label as string,
      field: h.field as string,
      oldValue: h.old_value as string | null,
      newValue: h.new_value as string | null,
      createdAt: h.created_at as string,
    })),
    labelIds: (labels.data ?? []).map((r) => r.label_id as string),
    watcherIds: (watchers.data ?? []).map((r) => r.employee_id as string),
    files: ((files.data ?? []) as unknown as FileRow[])
      .filter((r) => r.file && !r.file.archived_at)
      .map((r) => ({
        id: r.file!.id,
        name: r.file!.name,
        mime: r.file!.mime,
        size: r.file!.size,
        addedBy: r.added_by,
        createdAt: r.created_at,
      })),
    pendingMoreTime: approvals.data
      ? {
          id: approvals.data.id as string,
          requestedDueDate: approvals.data.requested_due_date as string,
          message: approvals.data.message as string,
        }
      : null,
  };
}

export type PendingApproval = {
  id: string;
  requestedById: string;
  approverId: string | null;
  taskId: string;
  taskCode: string;
  taskTitle: string;
  currentDueDate: string;
  requestedDueDate: string;
  message: string;
  createdAt: string;
};

/** "Need more time" requests waiting for a decision that this person can see. */
export async function loadPendingApprovals(): Promise<PendingApproval[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("approvals")
    .select(
      "id, requested_by, approver_id, task_id, requested_due_date, message, created_at, task:tasks(code, title, due_date)",
    )
    .eq("kind", "more_time")
    .eq("status", "pending")
    .order("created_at");

  return (data ?? []).flatMap((a) => {
    const task = a.task as unknown as { code: string; title: string; due_date: string } | null;
    if (!task) return [];
    return [
      {
        id: a.id as string,
        requestedById: a.requested_by as string,
        approverId: a.approver_id as string | null,
        taskId: a.task_id as string,
        taskCode: task.code,
        taskTitle: task.title,
        currentDueDate: task.due_date,
        requestedDueDate: a.requested_due_date as string,
        message: a.message as string,
        createdAt: a.created_at as string,
      },
    ];
  });
}

export type TeamRequest = {
  id: string;
  requestedById: string;
  approverId: string | null;
  teamId: string;
  requestedDueDate: string | null;
  message: string;
  createdAt: string;
};

/** "Ask another team" requests waiting for an answer that this person can see. */
export async function loadPendingTeamRequests(): Promise<TeamRequest[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("approvals")
    .select("id, requested_by, approver_id, team_id, requested_due_date, message, created_at")
    .eq("kind", "cross_team")
    .eq("status", "pending")
    .order("created_at");
  return (data ?? []).map((a) => ({
    id: a.id as string,
    requestedById: a.requested_by as string,
    approverId: a.approver_id as string | null,
    teamId: a.team_id as string,
    requestedDueDate: a.requested_due_date as string | null,
    message: a.message as string,
    createdAt: a.created_at as string,
  }));
}
