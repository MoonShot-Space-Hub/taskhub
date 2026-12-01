"use server";

import { revalidatePath } from "next/cache";
import {
  canAskMoreTime,
  canAssignTo,
  canManageLabels,
  canManageTask,
  canUpdateTask,
} from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import type { Repeat } from "@/lib/tasks/repeat";
import { loadPeopleFacts } from "@/server/people-facts";
import type { Label } from "@/lib/tasks/model";
import {
  archiveLabel,
  createLabel,
  removeView,
  saveView,
  setTaskLabel,
  updateLabel,
  setWatching,
  type LabelColor,
} from "@/server/task-extras";
import { loadLabels, loadTaskDetail, type TaskDetail } from "@/server/task-queries";
import {
  addComment,
  addStep,
  archiveTaskFile,
  attachTaskFile,
  askMoreTime,
  assignTaskToTeam,
  changeStatus,
  createTask,
  decideMoreTime,
  editTask,
  prepareTaskUpload,
  removeStep,
  setStepDone,
  type StatusAction,
} from "@/server/tasks";
import { createServiceClient } from "@/lib/supabase/admin";
import { loadDirectory } from "@/server/directory";

function done<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function createTaskAction(input: {
  title: string;
  ownerId: string;
  dueDate: string;
  priority?: "low" | "medium" | "high";
  details?: string;
  repeat?: Repeat;
}) {
  return done(await createTask(await getCurrentEmployee(), input));
}

/** Teams for the Manager's "Assign a task" team picker (owner, 2026-11-26). */
export async function assignableTeamsAction(): Promise<{ id: string; name: string }[]> {
  await getCurrentEmployee(); // signed in and on the team list, like every other action
  const { teams } = await loadDirectory();
  return teams
    .filter((t) => !t.isHidden)
    .map((t) => ({ id: t.id, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function assignTaskToTeamAction(input: {
  title: string;
  teamId: string;
  dueDate: string;
  kind?: "task" | "record";
}) {
  return done(await assignTaskToTeam(await getCurrentEmployee(), input));
}

export async function changeStatusAction(taskId: string, action: StatusAction, blocker?: string) {
  return done(await changeStatus(await getCurrentEmployee(), taskId, action, blocker));
}

export async function editTaskAction(
  taskId: string,
  input: {
    dueDate?: string;
    startDate?: string;
    priority?: "low" | "medium" | "high";
    ownerId?: string;
    repeat?: Repeat;
  },
) {
  return done(await editTask(await getCurrentEmployee(), taskId, input));
}

export async function addCommentAction(taskId: string, body: string) {
  return done(await addComment(await getCurrentEmployee(), taskId, body));
}

export async function prepareTaskUploadAction(
  taskId: string,
  file: { name: string; mime: string; size: number },
) {
  return prepareTaskUpload(await getCurrentEmployee(), taskId, file);
}

export async function attachTaskFileAction(
  taskId: string,
  file: { path: string; name: string; mime: string; size: number },
) {
  return done(await attachTaskFile(await getCurrentEmployee(), taskId, file));
}

export async function archiveTaskFileAction(fileId: string) {
  return done(await archiveTaskFile(await getCurrentEmployee(), fileId));
}

export async function createLabelAction(name: string, color: LabelColor) {
  return done(await createLabel(await getCurrentEmployee(), { name, color }));
}

export async function updateLabelAction(labelId: string, name: string, color: LabelColor) {
  return done(await updateLabel(await getCurrentEmployee(), labelId, { name, color }));
}

export async function archiveLabelAction(labelId: string) {
  return done(await archiveLabel(await getCurrentEmployee(), labelId));
}

export async function setTaskLabelAction(taskId: string, labelId: string, on: boolean) {
  return done(await setTaskLabel(await getCurrentEmployee(), taskId, labelId, on));
}

export async function setWatchingAction(taskId: string, on: boolean) {
  return done(await setWatching(await getCurrentEmployee(), taskId, on));
}

export async function saveViewAction(name: string, query: string) {
  const result = await saveView(await getCurrentEmployee(), name, query);
  if (result.ok) revalidatePath("/tasks");
  return result;
}

export async function removeViewAction(viewId: string) {
  const result = await removeView(await getCurrentEmployee(), viewId);
  if (result.ok) revalidatePath("/tasks");
  return result;
}

export async function addStepAction(taskId: string, body: string) {
  return done(await addStep(await getCurrentEmployee(), taskId, body));
}

export async function setStepDoneAction(stepId: string, isDone: boolean) {
  return done(await setStepDone(await getCurrentEmployee(), stepId, isDone));
}

export async function removeStepAction(stepId: string) {
  return done(await removeStep(await getCurrentEmployee(), stepId));
}

export async function askMoreTimeAction(taskId: string, newDate: string, reason: string) {
  return done(await askMoreTime(await getCurrentEmployee(), taskId, newDate, reason));
}

export async function decideMoreTimeAction(approvalId: string, approve: boolean, note: string) {
  return done(await decideMoreTime(await getCurrentEmployee(), approvalId, approve, note));
}

export type TaskSheetData = TaskDetail & {
  /** Labels that can be put on tasks. */
  allLabels: Label[];
  can: {
    update: boolean;
    manage: boolean;
    askMoreTime: boolean;
    comment: boolean;
    makeLabels: boolean;
  };
};

/** Everything the task sheet shows, plus which buttons this person may use. */
export async function loadTaskSheetAction(taskId: string): Promise<TaskSheetData | null> {
  const me = await getCurrentEmployee();
  const [detail, allLabels] = await Promise.all([loadTaskDetail(taskId), loadLabels()]);
  if (!detail) return null; // Row Level Security hides it

  const db = createServiceClient(me.id);
  const owner = (await loadPeopleFacts(db, [detail.task.ownerId])).get(detail.task.ownerId);
  const facts = {
    ownerId: detail.task.ownerId,
    createdById: detail.task.createdById,
    teamId: detail.task.teamId,
    ownerLevel: owner?.accessLevel ?? "MEMBER",
  };
  return {
    ...detail,
    allLabels,
    can: {
      update: canUpdateTask(me, facts),
      manage: canManageTask(me, facts),
      askMoreTime: canAskMoreTime(me, facts),
      comment: true, // they can see it, so they may comment
      makeLabels: canManageLabels(me),
    },
  };
}

/** People this person may give tasks to (for the "Who" field). */
export async function assignablePeopleAction(): Promise<
  { id: string; name: string; teamId: string }[]
> {
  const me = await getCurrentEmployee();
  const db = createServiceClient(me.id);
  const { data } = await db
    .from("employees")
    .select("id")
    .eq("active", true)
    .eq("is_hidden", false);
  const facts = await loadPeopleFacts(
    db,
    (data ?? []).map((r) => r.id as string),
  );
  return [...facts.values()]
    .filter((p) => canAssignTo(me, p))
    .map((p) => ({ id: p.id, name: p.name, teamId: p.mainTeamId }))
    .sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : a.name.localeCompare(b.name)));
}
