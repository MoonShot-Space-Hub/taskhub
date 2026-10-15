"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeam, getCurrentUser, getTeamMembers } from "@/lib/data";
import { PRIORITIES, STATUSES, type TaskPriority, type TaskStatus } from "@/lib/types";
import type { FormState } from "./auth";

async function readTaskFields(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const statusInput = String(formData.get("status") ?? "todo");
  const priorityInput = String(formData.get("priority") ?? "medium");
  const dueInput = String(formData.get("due_date") ?? "");
  const assigneeInput = String(formData.get("assignee_id") ?? "");

  const status = (
    STATUSES.some((s) => s.value === statusInput) ? statusInput : "todo"
  ) as TaskStatus;
  const priority = (
    PRIORITIES.some((p) => p.value === priorityInput) ? priorityInput : "medium"
  ) as TaskPriority;
  const due_date = /^\d{4}-\d{2}-\d{2}$/.test(dueInput) ? dueInput : null;

  // Only people in the current team can be assigned.
  let assignee_id: string | null = null;
  if (assigneeInput) {
    const team = await getCurrentTeam();
    const members = await getTeamMembers(team.id);
    if (members.some((m) => m.user_id === assigneeInput)) assignee_id = assigneeInput;
  }

  return { title, description, status, priority, due_date, assignee_id };
}

export async function createTask(
  projectId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const fields = await readTaskFields(formData);
  if (!fields.title) return { error: "Give the task a title." };

  const user = await getCurrentUser();
  const supabase = await createClient();

  const { data: last } = await supabase
    .from("tasks")
    .select("position")
    .eq("project_id", projectId)
    .eq("status", fields.status)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("tasks").insert({
    ...fields,
    project_id: projectId,
    position: (last?.position ?? 0) + 1000,
    created_by: user.id,
  });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { message: "created" };
}

export async function updateTask(
  taskId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const fields = await readTaskFields(formData);
  if (!fields.title) return { error: "Give the task a title." };

  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update(fields).eq("id", taskId);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { message: "saved" };
}

export async function moveTask(taskId: string, status: TaskStatus, position: number) {
  if (!STATUSES.some((s) => s.value === status) || !Number.isFinite(position)) return;
  const supabase = await createClient();
  await supabase.from("tasks").update({ status, position }).eq("id", taskId);
  revalidatePath("/", "layout");
}

export async function deleteTask(taskId: string) {
  const supabase = await createClient();
  await supabase.from("tasks").delete().eq("id", taskId);
  revalidatePath("/", "layout");
}
