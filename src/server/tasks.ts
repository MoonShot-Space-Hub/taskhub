import "server-only";
import { z } from "zod";
import { istDate } from "@/lib/dates";
import {
  canAskMoreTime,
  canAssignTo,
  canComment,
  canManageTask,
  canUpdateTask,
  hasCompanyView,
  type TaskFacts,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { PRIORITIES, type TaskStatus } from "@/lib/tasks/model";
import { loadPeopleFacts } from "./people-facts";

/**
 * Every task change: zod → permissions.ts → service-role write that names the actor
 * (the database writes task_history with it). Never trust the browser.
 */

export type TaskError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "personRequired"
  | "dateInvalid"
  | "datePast"
  | "blockerRequired"
  | "reasonRequired"
  | "alreadyAsked"
  | "generic";
export type TaskResult = { ok: true; id?: string; code?: string } | { ok: false; error: TaskError };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");

type Db = ReturnType<typeof createServiceClient>;

async function loadSettings(db: Db) {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "members_see_team_tasks")
    .maybeSingle<{ value: boolean }>();
  return { membersSeeTeamTasks: data?.value !== false };
}

async function loadTaskFacts(
  db: Db,
  taskId: string,
): Promise<(TaskFacts & { id: string; status: TaskStatus; dueDate: string; code: string }) | null> {
  const { data } = await db
    .from("tasks")
    .select(
      "id, code, owner_id, created_by, team_id, status, due_date, owner:employees!tasks_owner_id_fkey(access_level)",
    )
    .eq("id", taskId)
    .maybeSingle();
  if (!data) return null;
  const owner = data.owner as unknown as { access_level: TaskFacts["ownerLevel"] } | null;
  return {
    id: data.id as string,
    code: data.code as string,
    ownerId: data.owner_id as string,
    createdById: data.created_by as string,
    teamId: data.team_id as string,
    ownerLevel: owner?.access_level ?? "MEMBER",
    status: data.status as TaskStatus,
    dueDate: data.due_date as string,
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export const newTaskInput = z.object({
  title: z.string().trim().min(1, "titleRequired").max(300),
  ownerId: z.uuid("personRequired"),
  dueDate: isoDate,
  priority: z.enum(PRIORITIES).default("medium"),
  details: z.string().trim().max(5000).default(""),
});

export async function createTask(
  actor: CurrentEmployee,
  raw: z.input<typeof newTaskInput>,
  origin: { source: "app" | "message"; sourceRef?: Record<string, string> } = { source: "app" },
): Promise<TaskResult> {
  const parsed = newTaskInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (input.dueDate < istDate()) return { ok: false, error: "datePast" };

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
      source: origin.source,
      source_ref: origin.sourceRef ?? {},
    })
    .select("id, code")
    .single<{ id: string; code: string }>();
  if (error || !data) return fail("create task", error?.message);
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

  const { error } = await db
    .from("tasks")
    .update({
      status: statusFor[action],
      blocker: action === "blocked" ? blocker.trim().slice(0, 1000) : "",
    })
    .eq("id", taskId);
  return error ? fail("change status", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Edit: due date, priority, reassign (managers only)
// ---------------------------------------------------------------------------

export const editInput = z.object({
  dueDate: isoDate.optional(),
  priority: z.enum(PRIORITIES).optional(),
  ownerId: z.uuid().optional(),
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

  const changes: Record<string, string> = {};
  if (input.dueDate && input.dueDate !== task.dueDate) {
    if (input.dueDate < istDate()) return { ok: false, error: "datePast" };
    changes.due_date = input.dueDate;
  }
  if (input.priority) changes.priority = input.priority;
  if (input.ownerId && input.ownerId !== task.ownerId) {
    const owner = (await loadPeopleFacts(db, [input.ownerId])).get(input.ownerId);
    if (!owner || !canAssignTo(actor, owner)) return { ok: false, error: "notAllowed" };
    changes.owner_id = owner.id;
    changes.team_id = owner.mainTeamId;
  }
  if (Object.keys(changes).length === 0) return { ok: true };

  const { error } = await db.from("tasks").update(changes).eq("id", taskId);
  return error ? fail("edit task", error.message) : { ok: true };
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
  return error ? fail("add comment", error.message) : { ok: true };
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

  const { data: existing } = await db
    .from("approvals")
    .select("id")
    .eq("task_id", taskId)
    .eq("kind", "more_time")
    .eq("status", "pending")
    .maybeSingle();
  if (existing) return { ok: false, error: "alreadyAsked" };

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
  return error ? fail("ask more time", error.message) : { ok: true };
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
    .select("id, approver_id, task_id, requested_due_date, status")
    .eq("id", approvalId)
    .eq("kind", "more_time")
    .maybeSingle<{
      id: string;
      approver_id: string | null;
      task_id: string;
      requested_due_date: string;
      status: string;
    }>();
  if (!approval || approval.status !== "pending") return { ok: false, error: "notFound" };

  // The named approver, or the manager / founders, may decide.
  const isApprover = approval.approver_id === actor.id;
  const isSenior =
    hasCompanyView(actor) && (actor.accessLevel === "MANAGER" || actor.accessLevel === "FOUNDER");
  if (!isApprover && !isSenior) return { ok: false, error: "notAllowed" };
  if (!approve && !note.trim()) return { ok: false, error: "reasonRequired" };

  if (approve) {
    const { error } = await db
      .from("tasks")
      .update({ due_date: approval.requested_due_date })
      .eq("id", approval.task_id);
    if (error) return fail("approve more time", error.message);
  }
  const { error } = await db
    .from("approvals")
    .update({
      status: approve ? "approved" : "declined",
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
      decision_note: note.trim().slice(0, 1000),
    })
    .eq("id", approvalId);
  return error ? fail("decide more time", error.message) : { ok: true };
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
