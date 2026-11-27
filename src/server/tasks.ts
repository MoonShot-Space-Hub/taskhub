import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CHAT_BUCKET,
  MAX_FILE_BYTES,
  baseMime,
  isAllowedMime,
  safeFileName,
} from "@/lib/chat-files";
import { addDays, earliestNewTaskDate, istDate } from "@/lib/dates";
import {
  canAskMoreTime,
  canAssignTo,
  canComment,
  canManageTask,
  canSeeTask,
  canUpdateTask,
  hasCompanyView,
  isTopLevel,
  type TaskFacts,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { PRIORITIES, TASK_KINDS, type Priority, type TaskStatus } from "@/lib/tasks/model";
import { REPEATS, nextDueDate, type Repeat } from "@/lib/tasks/repeat";
import { taskLink } from "@/lib/notifications";
import { STATUS_WORDS, runAutomations } from "./automations";
import { attachedFile, uploadInput, type UploadResult } from "./chat-files";
import { loadDirectory } from "./directory";
import { notify, type Alert } from "./notify";
import { loadPeopleFacts } from "./people-facts";
import { loadWorkCalendar } from "./work-calendar";

/**
 * Every task change: zod → permissions.ts → service-role write that names the actor
 * (the database writes task_history with it). Never trust the browser.
 */

export type TaskError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "personRequired"
  | "teamRequired"
  | "noHod"
  | "dateInvalid"
  | "datePast"
  | "blockerRequired"
  | "reasonRequired"
  | "alreadyAsked"
  | "startAfterEnd"
  | "generic";
export type TaskResult = { ok: true; id?: string; code?: string } | { ok: false; error: TaskError };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");

type Db = ReturnType<typeof createServiceClient>;

/** People watching a task (they get the same alerts as the owner and the giver). */
async function watchersOf(db: Db, taskId: string): Promise<string[]> {
  const { data } = await db
    .from("task_watchers")
    .select("employee_id")
    .eq("task_id", taskId)
    .is("removed_at", null);
  return (data ?? []).map((r) => r.employee_id as string);
}

/**
 * The same alert for everyone watching the task who may still see it (a watcher who
 * changed team, or lost team view, gets nothing).
 */
async function toWatchers(
  db: Db,
  task: TaskFacts & { id: string },
  alert: Omit<Alert, "to">,
): Promise<Alert[]> {
  const ids = await watchersOf(db, task.id);
  if (ids.length === 0) return [];
  const [people, settings] = await Promise.all([loadPeopleFacts(db, ids), loadSettings(db)]);
  return ids
    .filter((id) => {
      const person = people.get(id);
      return person !== undefined && canSeeTask(person, task, settings);
    })
    .map((to) => ({ ...alert, to }));
}

export async function loadSettings(db: Db) {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "members_see_team_tasks")
    .maybeSingle<{ value: boolean }>();
  return { membersSeeTeamTasks: data?.value !== false };
}

export async function loadTaskFacts(
  db: Db,
  taskId: string,
): Promise<
  | (TaskFacts & {
      id: string;
      status: TaskStatus;
      dueDate: string;
      code: string;
      title: string;
      details: string;
      priority: Priority;
      repeat: Repeat;
      startDate: string | null;
      projectTaskId: string | null;
    })
  | null
> {
  const { data } = await db
    .from("tasks")
    .select(
      "id, code, title, details, priority, repeat, owner_id, created_by, team_id, status, due_date, start_date, project_task_id, owner:employees!tasks_owner_id_fkey(access_level)",
    )
    .eq("id", taskId)
    .maybeSingle();
  if (!data) return null;
  const owner = data.owner as unknown as { access_level: TaskFacts["ownerLevel"] } | null;
  return {
    id: data.id as string,
    code: data.code as string,
    title: data.title as string,
    details: data.details as string,
    priority: data.priority as Priority,
    repeat: data.repeat as Repeat,
    ownerId: data.owner_id as string,
    createdById: data.created_by as string,
    teamId: data.team_id as string,
    ownerLevel: owner?.access_level ?? "MEMBER",
    status: data.status as TaskStatus,
    dueDate: data.due_date as string,
    startDate: (data.start_date as string | null) ?? null,
    projectTaskId: (data.project_task_id as string | null) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export const newTaskInput = z.object({
  /** Required again (owner, 2026-11-23): the card must show the work, not "Task for <name>". */
  title: z.string().trim().min(1, "titleRequired").max(300),
  ownerId: z.uuid("personRequired"),
  dueDate: isoDate,
  priority: z.enum(PRIORITIES).default("medium"),
  details: z.string().trim().max(5000).default(""),
  repeat: z.enum(REPEATS).default("none"),
});

export async function createTask(
  actor: CurrentEmployee,
  raw: z.input<typeof newTaskInput>,
  origin: {
    source: "app" | "message";
    sourceRef?: Record<string, string>;
    /** Excel import: no alert per task (one summary alert is sent after). */
    quiet?: boolean;
  } = { source: "app" },
): Promise<TaskResult> {
  const parsed = newTaskInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (input.dueDate < earliestNewTaskDate()) return { ok: false, error: "datePast" };

  const db = createServiceClient(actor.id);
  const people = await loadPeopleFacts(db, [input.ownerId]);
  const owner = people.get(input.ownerId);
  if (!owner || !canAssignTo(actor, owner)) return { ok: false, error: "notAllowed" };

  const { data, error } = await db
    .from("tasks")
    .insert({
      title: input.title,
      details: input.details,
      owner_id: owner.id,
      created_by: actor.id,
      team_id: owner.mainTeamId,
      due_date: input.dueDate,
      priority: input.priority,
      repeat: input.repeat,
      source: origin.source,
      source_ref: origin.sourceRef ?? {},
    })
    .select("id, code")
    .single<{ id: string; code: string }>();
  if (error || !data) return fail("create task", error?.message);
  if (!origin.quiet)
    await notify(db, actor.id, [
      {
        to: owner.id,
        kind: "task_assigned",
        link: taskLink(data.id),
        params: {
          from: actor.name,
          task: input.title,
          date: input.dueDate,
        },
      },
    ]);
  return { ok: true, id: data.id, code: data.code };
}

export const assignToTeamInput = z.object({
  title: z.string().trim().min(1, "titleRequired").max(300),
  teamId: z.uuid("teamRequired"),
  dueDate: isoDate,
  kind: z.enum(TASK_KINDS).default("task"),
});

/**
 * The Manager's simplified "assign a task" (owner, 2026-11-26): just what, which
 * team, and a deadline — no picking a person. The task goes to that team's HOD as
 * its owner, and every other active member of the team watches it too, so the
 * whole team gets the alert ("select the team, and according to that HOD and to
 * that team members the task will be assigned automatically... everyone goes the
 * message"). Manager-only; everyone else keeps the usual What/Who/By-when form.
 * `kind` (owner, 2026-11-27, "2 option type or record like that"): Task or Record,
 * a tag only — does not change anything else here.
 */
export async function assignTaskToTeam(
  actor: CurrentEmployee,
  raw: z.input<typeof assignToTeamInput>,
): Promise<TaskResult> {
  if (actor.accessLevel !== "MANAGER") return { ok: false, error: "notAllowed" };
  const parsed = assignToTeamInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (input.dueDate < earliestNewTaskDate()) return { ok: false, error: "datePast" };

  const { teams, people } = await loadDirectory();
  const team = teams.find((x) => x.id === input.teamId);
  if (!team) return { ok: false, error: "teamRequired" };
  const hods = people.filter(
    (p) => p.active && !p.isHidden && p.leadTeamIds.includes(input.teamId),
  );
  const [owner] = hods;
  if (!owner) return { ok: false, error: "noHod" };
  const rest = people.filter(
    (p) =>
      p.active &&
      !p.isHidden &&
      p.id !== owner.id &&
      (p.mainTeamId === input.teamId ||
        p.extraTeamIds.includes(input.teamId) ||
        hods.some((h) => h.id === p.id)),
  );

  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("tasks")
    .insert({
      title: input.title,
      details: "",
      owner_id: owner.id,
      created_by: actor.id,
      team_id: input.teamId,
      due_date: input.dueDate,
      priority: "medium",
      source: "app",
      kind: input.kind,
    })
    .select("id, code")
    .single<{ id: string; code: string }>();
  if (error || !data) return fail("assign task to team", error?.message);

  if (rest.length > 0) {
    const { error: watchError } = await db
      .from("task_watchers")
      .insert(rest.map((p) => ({ task_id: data.id, employee_id: p.id })));
    if (watchError) console.error("Could not add team watchers:", watchError.message);
  }

  const params = { from: actor.name, task: input.title, date: input.dueDate };
  await notify(db, actor.id, [
    { to: owner.id, kind: "task_assigned", link: taskLink(data.id), params },
    ...rest.map((p) => ({
      to: p.id,
      kind: "task_assigned" as const,
      link: taskLink(data.id),
      params,
    })),
  ]);

  return { ok: true, id: data.id, code: data.code };
}

// ---------------------------------------------------------------------------
// Status: Start · Mark done · I'm blocked · Reopen (owner or managers)
//         On hold · Cancel (managers only)
// ---------------------------------------------------------------------------

export const STATUS_ACTIONS = ["start", "done", "blocked", "reopen", "hold", "cancel"] as const;
export type StatusAction = (typeof STATUS_ACTIONS)[number];

const statusFor: Record<StatusAction, TaskStatus> = {
  start: "in_progress",
  done: "done",
  blocked: "blocked",
  reopen: "in_progress",
  hold: "on_hold",
  cancel: "cancelled",
};

export async function changeStatus(
  actor: CurrentEmployee,
  taskId: string,
  action: StatusAction,
  blocker = "",
): Promise<TaskResult> {
  if (!STATUS_ACTIONS.includes(action)) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };

  const managerOnly = action === "hold" || action === "cancel";
  const allowed = managerOnly ? canManageTask(actor, task) : canUpdateTask(actor, task);
  if (!allowed) return { ok: false, error: "notAllowed" };
  if (action === "blocked" && !blocker.trim()) return { ok: false, error: "blockerRequired" };
  // Same status again (double tap, two screens): nothing changes, nobody is alerted again.
  if (task.status === statusFor[action] && action !== "blocked") return { ok: true };

  // Only from the status we read: if someone else changed it meanwhile, alerts and
  // automations run once, for the change that actually happened.
  const { data: changed, error } = await db
    .from("tasks")
    .update({
      status: statusFor[action],
      blocker: action === "blocked" ? blocker.trim().slice(0, 1000) : "",
    })
    .eq("id", taskId)
    .eq("status", task.status)
    .select("id");
  if (error) return fail("change status", error.message);
  if (!changed || changed.length === 0) return { ok: true };
  // A new blocker note on an already-blocked task updates the note without new alerts.
  if (task.status === statusFor[action]) return { ok: true };

  // Done / blocked → whoever gave the task. On hold / cancelled → the owner.
  const params = { from: actor.name, task: task.title, note: blocker.trim() };
  const link = taskLink(taskId);
  if (action === "done") {
    await notify(db, actor.id, [
      { to: task.createdById, kind: "task_done", link, params },
      ...(await toWatchers(db, task, { kind: "task_done", link, params })),
    ]);
    await makeNextRepeat(db, task);
  } else if (action === "blocked") {
    await notify(db, actor.id, [
      { to: task.createdById, kind: "task_blocked", link, params },
      ...(await toWatchers(db, task, { kind: "task_blocked", link, params })),
    ]);
  } else if (action === "hold" || action === "cancel") {
    const kind = action === "hold" ? "task_on_hold" : "task_cancelled";
    await notify(db, actor.id, [{ to: task.ownerId, kind, link, params }]);
  }
  // Rules like "when a Sales task is Blocked, tell the HOD" (Automations).
  await runAutomations(
    db,
    actor,
    { kind: "task_status", teamId: task.teamId, status: statusFor[action] },
    {
      id: taskId,
      title: task.title,
      ownerId: task.ownerId,
      createdById: task.createdById,
      link,
      statusLabel: STATUS_WORDS[statusFor[action]] ?? statusFor[action],
    },
  );
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Edit: due date, priority, reassign (managers only)
// ---------------------------------------------------------------------------

export const editInput = z.object({
  dueDate: isoDate.optional(),
  /** Optional start date ("" = none): the calendar shows the task from start to end. */
  startDate: z.union([isoDate, z.literal("")]).optional(),
  priority: z.enum(PRIORITIES).optional(),
  ownerId: z.uuid().optional(),
  repeat: z.enum(REPEATS).optional(),
});

export async function editTask(
  actor: CurrentEmployee,
  taskId: string,
  raw: z.input<typeof editInput>,
): Promise<TaskResult> {
  const parsed = editInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;

  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canManageTask(actor, task)) return { ok: false, error: "notAllowed" };

  const changes: Record<string, string | null> = {};
  if (input.dueDate && input.dueDate !== task.dueDate) {
    if (input.dueDate < istDate()) return { ok: false, error: "datePast" };
    changes.due_date = input.dueDate;
  }
  if (input.startDate !== undefined) {
    const start = input.startDate || null;
    if (start && start > (input.dueDate ?? task.dueDate)) {
      return { ok: false, error: "startAfterEnd" };
    }
    if (start !== task.startDate) changes.start_date = start;
  }
  if (input.priority) changes.priority = input.priority;
  if (input.repeat && input.repeat !== task.repeat) changes.repeat = input.repeat;
  if (input.ownerId && input.ownerId !== task.ownerId) {
    const owner = (await loadPeopleFacts(db, [input.ownerId])).get(input.ownerId);
    if (!owner || !canAssignTo(actor, owner)) return { ok: false, error: "notAllowed" };
    changes.owner_id = owner.id;
    changes.team_id = owner.mainTeamId;
  }
  if (Object.keys(changes).length === 0) return { ok: true };

  const { error } = await db.from("tasks").update(changes).eq("id", taskId);
  if (error) return fail("edit task", error.message);

  const link = taskLink(taskId);
  const date = changes.due_date ?? task.dueDate;
  if (changes.owner_id) {
    await notify(db, actor.id, [
      {
        to: changes.owner_id,
        kind: "task_assigned",
        link,
        params: { from: actor.name, task: task.title, date },
      },
    ]);
  } else if (changes.due_date) {
    await notify(db, actor.id, [
      {
        to: task.ownerId,
        kind: "due_changed",
        link,
        params: { from: actor.name, task: task.title, date },
      },
      ...(await toWatchers(db, task, {
        kind: "due_changed",
        link,
        params: { from: actor.name, task: task.title, date },
      })),
    ]);
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Comments (anyone who can see the task)
// ---------------------------------------------------------------------------

export async function addComment(
  actor: CurrentEmployee,
  taskId: string,
  body: string,
): Promise<TaskResult> {
  const text = body.trim().slice(0, 5000);
  if (!text) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canComment(actor, task, await loadSettings(db))) return { ok: false, error: "notAllowed" };

  const { error } = await db
    .from("task_comments")
    .insert({ task_id: taskId, author_id: actor.id, body: text });
  if (error) return fail("add comment", error.message);
  const params = { from: actor.name, code: task.code, task: task.title, text };
  const link = taskLink(taskId);
  await notify(db, actor.id, [
    { to: task.ownerId, kind: "comment", link, params },
    { to: task.createdById, kind: "comment", link, params },
    ...(await toWatchers(db, task, { kind: "comment", link, params })),
  ]);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// "Need more time" → the owner's approver decides
// ---------------------------------------------------------------------------

export async function askMoreTime(
  actor: CurrentEmployee,
  taskId: string,
  newDate: string,
  reason: string,
): Promise<TaskResult> {
  if (!isoDate.safeParse(newDate).success) return { ok: false, error: "dateInvalid" };
  if (!reason.trim()) return { ok: false, error: "reasonRequired" };
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canAskMoreTime(actor, task)) return { ok: false, error: "notAllowed" };
  if (newDate <= task.dueDate || newDate < istDate()) return { ok: false, error: "datePast" };

  const { count: pending } = await db
    .from("approvals")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId)
    .eq("kind", "more_time")
    .eq("status", "pending");
  if (pending) return { ok: false, error: "alreadyAsked" };

  const { data: approverId } = await db.rpc("approver_for", { p_employee: actor.id });
  if (!approverId) {
    // Founders have nobody above them: the new date simply applies.
    const { error } = await db.from("tasks").update({ due_date: newDate }).eq("id", taskId);
    return error ? fail("move due date", error.message) : { ok: true };
  }

  const { error } = await db.from("approvals").insert({
    kind: "more_time",
    requested_by: actor.id,
    approver_id: approverId as string,
    task_id: taskId,
    team_id: task.teamId,
    requested_due_date: newDate,
    message: reason.trim().slice(0, 1000),
  });
  // 23505: a request went in at the same moment (one pending request per task, migration 4000).
  if (error?.code === "23505") return { ok: false, error: "alreadyAsked" };
  if (error) return fail("ask more time", error.message);
  await notify(db, actor.id, [
    {
      to: approverId as string,
      kind: "more_time_asked",
      link: "/",
      params: { from: actor.name, task: task.title, date: newDate, note: reason.trim() },
    },
  ]);
  return { ok: true };
}

/** Approve (moves the due date) or decline (with a note). */
export async function decideMoreTime(
  actor: CurrentEmployee,
  approvalId: string,
  approve: boolean,
  note: string,
): Promise<TaskResult> {
  const db = createServiceClient(actor.id);
  const { data: approval } = await db
    .from("approvals")
    .select(
      "id, approver_id, requested_by, task_id, requested_due_date, status, task:tasks!approvals_task_id_fkey(title)",
    )
    .eq("id", approvalId)
    .eq("kind", "more_time")
    .maybeSingle<{
      id: string;
      approver_id: string | null;
      requested_by: string;
      task_id: string;
      requested_due_date: string;
      status: string;
      task: { title: string } | null;
    }>();
  if (!approval || approval.status !== "pending") return { ok: false, error: "notFound" };

  // The named approver, or the manager / founders, may decide.
  const isApprover = approval.approver_id === actor.id;
  const isSenior = hasCompanyView(actor) && (actor.accessLevel === "MANAGER" || isTopLevel(actor));
  if (!isApprover && !isSenior) return { ok: false, error: "notAllowed" };
  if (!approve && !note.trim()) return { ok: false, error: "reasonRequired" };
  if (approve && approval.requested_due_date < istDate()) return { ok: false, error: "datePast" };

  // Claim the decision first: if two people tap at once, only one of them wins.
  const { data: claimed, error } = await db
    .from("approvals")
    .update({
      status: approve ? "approved" : "declined",
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
      decision_note: note.trim().slice(0, 1000),
    })
    .eq("id", approvalId)
    .eq("status", "pending")
    .select("id");
  if (error) return fail("decide more time", error.message);
  if (!claimed || claimed.length === 0) return { ok: false, error: "notFound" };

  if (approve) {
    const { error: moveError } = await db
      .from("tasks")
      .update({ due_date: approval.requested_due_date })
      .eq("id", approval.task_id);
    if (moveError) return fail("approve more time", moveError.message);
  }
  await notify(db, actor.id, [
    {
      to: approval.requested_by,
      kind: approve ? "more_time_approved" : "more_time_declined",
      link: taskLink(approval.task_id),
      params: {
        from: actor.name,
        task: approval.task?.title ?? "",
        date: approval.requested_due_date,
        note: note.trim(),
      },
    },
  ]);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Repeating tasks: Done → the next copy (same person, giver, steps) appears.
// ---------------------------------------------------------------------------

async function makeNextRepeat(
  db: Db,
  task: NonNullable<Awaited<ReturnType<typeof loadTaskFacts>>>,
) {
  const due = nextDueDate(task.repeat, task.dueDate, istDate(), await loadWorkCalendar(db));
  if (!due) return;
  // A project sub task stays in its project, and keeps the same length (start → end).
  const span =
    task.startDate && task.startDate <= task.dueDate
      ? Math.round((Date.parse(task.dueDate) - Date.parse(task.startDate)) / 86_400_000)
      : null;
  const { data: next, error } = await db
    .from("tasks")
    .insert({
      title: task.title,
      details: task.details,
      owner_id: task.ownerId,
      created_by: task.createdById,
      team_id: task.teamId,
      due_date: due,
      priority: task.priority,
      repeat: task.repeat,
      repeated_from: task.id,
      source: "app",
      project_task_id: task.projectTaskId,
      start_date: span === null ? null : addDays(due, -span),
    })
    .select("id")
    .single<{ id: string }>();
  // A unique index stops a second copy if the task is reopened and done again.
  if (error || !next) return;

  const { data: steps } = await db
    .from("task_steps")
    .select("body, position")
    .eq("task_id", task.id)
    .is("removed_at", null)
    .order("position");
  if (steps?.length) {
    await db.from("task_steps").insert(
      steps.map((s) => ({
        task_id: next.id,
        body: s.body as string,
        position: s.position as number,
        created_by: task.createdById,
      })),
    );
  }
}

// ---------------------------------------------------------------------------
// Steps (checklist): the owner and anyone who can manage the task.
// ---------------------------------------------------------------------------

async function loadStep(db: Db, stepId: string) {
  if (!z.uuid().safeParse(stepId).success) return null;
  const { data } = await db
    .from("task_steps")
    .select("id, task_id, done_at, removed_at")
    .eq("id", stepId)
    .maybeSingle<{
      id: string;
      task_id: string;
      done_at: string | null;
      removed_at: string | null;
    }>();
  return data && !data.removed_at ? data : null;
}

export async function addStep(
  actor: CurrentEmployee,
  taskId: string,
  body: string,
): Promise<TaskResult> {
  const text = body.trim().slice(0, 300);
  if (!text) return { ok: false, error: "titleRequired" };
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canUpdateTask(actor, task)) return { ok: false, error: "notAllowed" };

  const { count } = await db
    .from("task_steps")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId);
  if ((count ?? 0) >= 50) return { ok: false, error: "generic" };
  const { error } = await db
    .from("task_steps")
    .insert({ task_id: taskId, body: text, position: count ?? 0, created_by: actor.id });
  return error ? fail("add step", error.message) : { ok: true };
}

/** Tick or untick a step. */
export async function setStepDone(
  actor: CurrentEmployee,
  stepId: string,
  done: boolean,
): Promise<TaskResult> {
  const db = createServiceClient(actor.id);
  const step = await loadStep(db, stepId);
  if (!step) return { ok: false, error: "notFound" };
  const task = await loadTaskFacts(db, step.task_id);
  if (!task) return { ok: false, error: "notFound" };
  if (!canUpdateTask(actor, task)) return { ok: false, error: "notAllowed" };
  if (Boolean(step.done_at) === done) return { ok: true };

  const { error } = await db
    .from("task_steps")
    .update(
      done
        ? { done_at: new Date().toISOString(), done_by: actor.id }
        : { done_at: null, done_by: null },
    )
    .eq("id", stepId);
  return error ? fail("tick step", error.message) : { ok: true };
}

/** Hides a step added by mistake (kept in the database and in history). */
export async function removeStep(actor: CurrentEmployee, stepId: string): Promise<TaskResult> {
  const db = createServiceClient(actor.id);
  const step = await loadStep(db, stepId);
  if (!step) return { ok: false, error: "notFound" };
  const task = await loadTaskFacts(db, step.task_id);
  if (!task) return { ok: false, error: "notFound" };
  if (!canUpdateTask(actor, task)) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("task_steps")
    .update({ removed_at: new Date().toISOString() })
    .eq("id", stepId);
  return error ? fail("remove step", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Files on a task (photos, PDFs): anyone who may comment may add one. The browser
// uploads straight to private storage with a one-time link; the file is recorded only
// after it is really there. Removing = archiving (the uploader or a manager).
// ---------------------------------------------------------------------------

export async function prepareTaskUpload(
  actor: CurrentEmployee,
  taskId: string,
  raw: z.input<typeof uploadInput>,
): Promise<UploadResult> {
  const parsed = uploadInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: (raw.size ?? 0) > MAX_FILE_BYTES ? "fileTooBig" : "generic" };
  }
  if (!isAllowedMime(parsed.data.mime)) return { ok: false, error: "fileType" };
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task || !canComment(actor, task, await loadSettings(db))) {
    return { ok: false, error: "notAllowed" };
  }
  const path = `tasks/${taskId}/${randomUUID()}-${safeFileName(parsed.data.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Could not prepare task upload:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, path: data.path, token: data.token };
}

export async function attachTaskFile(
  actor: CurrentEmployee,
  taskId: string,
  raw: unknown,
): Promise<TaskResult> {
  const parsed = attachedFile.safeParse(raw);
  if (!parsed.success || !isAllowedMime(parsed.data.mime)) return { ok: false, error: "generic" };
  const file = parsed.data;
  // The path must be one we handed out for this task.
  if (!file.path.startsWith(`tasks/${taskId}/`) || file.path.includes("..")) {
    return { ok: false, error: "notAllowed" };
  }
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canComment(actor, task, await loadSettings(db))) return { ok: false, error: "notAllowed" };

  const folder = file.path.slice(0, file.path.lastIndexOf("/"));
  const objectName = file.path.slice(file.path.lastIndexOf("/") + 1);
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(folder, { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return { ok: false, error: "generic" };

  const { data: row, error } = await db
    .from("files")
    .insert({
      provider: "supabase",
      storage_path: file.path,
      name: file.name,
      mime: baseMime(file.mime),
      size: file.size,
      uploaded_by: actor.id,
      team_id: task.teamId,
      visibility: "task",
      task_id: taskId,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !row) return fail("record task file", error?.message);
  const { error: linkError } = await db
    .from("task_files")
    .insert({ task_id: taskId, file_id: row.id, added_by: actor.id });
  if (linkError) return fail("attach task file", linkError.message);

  const params = { from: actor.name, code: task.code, task: task.title, text: `📎 ${file.name}` };
  const link = taskLink(taskId);
  await notify(db, actor.id, [
    { to: task.ownerId, kind: "comment", link, params },
    { to: task.createdById, kind: "comment", link, params },
    ...(await toWatchers(db, task, { kind: "comment", link, params })),
  ]);
  return { ok: true, id: row.id };
}

export async function archiveTaskFile(actor: CurrentEmployee, fileId: string): Promise<TaskResult> {
  if (!z.uuid().safeParse(fileId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: file } = await db
    .from("files")
    .select("id, task_id, uploaded_by, archived_at")
    .eq("id", fileId)
    .maybeSingle<{
      id: string;
      task_id: string | null;
      uploaded_by: string;
      archived_at: string | null;
    }>();
  if (!file?.task_id || file.archived_at) return { ok: false, error: "notFound" };
  const task = await loadTaskFacts(db, file.task_id);
  if (!task) return { ok: false, error: "notFound" };
  if (file.uploaded_by !== actor.id && !canManageTask(actor, task)) {
    return { ok: false, error: "notAllowed" };
  }
  const { error } = await db
    .from("files")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", fileId);
  return error ? fail("archive task file", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------

function firstError(error: z.ZodError): TaskError {
  const known: TaskError[] = ["titleRequired", "personRequired", "dateInvalid"];
  const message = error.issues[0]?.message;
  return known.find((k) => k === message) ?? "generic";
}

function fail(what: string, message?: string): { ok: false; error: TaskError } {
  console.error(`Could not ${what}:`, message);
  return {
    ok: false,
    error: /permission|not allowed|42501/i.test(message ?? "") ? "notAllowed" : "generic",
  };
}
