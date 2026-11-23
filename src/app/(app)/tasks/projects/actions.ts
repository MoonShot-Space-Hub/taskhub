"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  archiveProject,
  archiveProjectTask,
  saveProject,
  saveProjectTask,
  restoreProjectItem,
  removeMilestone,
  saveMilestone,
  saveSubTask,
  setMilestoneDone,
  setProjectRepeat,
  loadProjectChoices,
  projectTeamChoices,
  setProjectStatus,
  type ProjectStatus,
  type milestoneInput,
  type projectInput,
  type projectTaskInput,
  type subTaskInput,
} from "@/server/projects";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function saveProjectAction(input: z.input<typeof projectInput>) {
  return refresh(await saveProject(await getCurrentEmployee(), input));
}

export async function archiveProjectAction(projectId: string) {
  return refresh(await archiveProject(await getCurrentEmployee(), projectId));
}

export async function saveProjectTaskAction(input: z.input<typeof projectTaskInput>) {
  return refresh(await saveProjectTask(await getCurrentEmployee(), input));
}

export async function archiveProjectTaskAction(id: string) {
  return refresh(await archiveProjectTask(await getCurrentEmployee(), id));
}

export async function saveSubTaskAction(input: z.input<typeof subTaskInput>) {
  return refresh(await saveSubTask(await getCurrentEmployee(), input));
}

export async function setProjectStatusAction(
  level: "project" | "task" | "sub",
  id: string,
  status: ProjectStatus,
  blocker = "",
) {
  return refresh(await setProjectStatus(await getCurrentEmployee(), level, id, status, blocker));
}

export async function restoreProjectItemAction(level: "project" | "task", id: string) {
  return refresh(await restoreProjectItem(await getCurrentEmployee(), level, id));
}

export async function saveMilestoneAction(input: z.input<typeof milestoneInput>) {
  return refresh(await saveMilestone(await getCurrentEmployee(), input));
}

export async function setMilestoneDoneAction(id: string, done: boolean) {
  return refresh(await setMilestoneDone(await getCurrentEmployee(), id, done));
}

export async function removeMilestoneAction(id: string) {
  return refresh(await removeMilestone(await getCurrentEmployee(), id));
}

export async function setProjectRepeatAction(
  level: "task" | "sub",
  id: string,
  repeat: "none" | "daily" | "weekly" | "monthly",
) {
  return refresh(await setProjectRepeat(await getCurrentEmployee(), level, id, repeat));
}

/** Add task → "Project work": projects I may change, with their open main tasks. */
export async function projectChoicesAction() {
  return loadProjectChoices(await getCurrentEmployee());
}

/**
 * Add task → "Project work" → "+ New project": the teams where this person may start a
 * project (same rule as the Projects page), and the one to pick first.
 */
export async function newProjectTeamsAction() {
  const { teams, defaultTeamId } = await projectTeamChoices(await getCurrentEmployee());
  const editable = teams.filter((t) => t.canEdit).map((t) => ({ id: t.id, name: t.name }));
  return {
    teams: editable,
    defaultTeamId: editable.some((t) => t.id === defaultTeamId)
      ? defaultTeamId
      : (editable[0]?.id ?? null),
  };
}
