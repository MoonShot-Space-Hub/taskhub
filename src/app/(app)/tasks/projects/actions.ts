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
  loadProjectTaskChoices,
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

/** Project tasks a new task can go under (Add task → "Part of a project?"). */
export async function projectTaskChoicesAction() {
  return loadProjectTaskChoices(await getCurrentEmployee());
}
