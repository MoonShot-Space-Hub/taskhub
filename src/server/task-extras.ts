import "server-only";
import { z } from "zod";
import { canComment, canManageLabels, canUpdateTask } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { cleanViewQuery } from "@/lib/tasks/views";
import { loadSettings, loadTaskFacts, type TaskResult } from "./tasks";

/**
 * Labels, watchers and saved views. Same path as every task change: zod →
 * permissions.ts → service-role write naming the actor (the database writes the
 * history). Nothing is deleted: taking off / stopping / removing sets removed_at.
 */

export const LABEL_COLORS = [
  "gray",
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "purple",
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export type LabelResult = TaskResult | { ok: false; error: "nameTaken" | "nameRequired" };

const labelInput = z.object({
  name: z.string().trim().min(1, "nameRequired").max(40),
  color: z.enum(LABEL_COLORS),
});

export async function createLabel(
  actor: CurrentEmployee,
  raw: z.input<typeof labelInput>,
): Promise<LabelResult> {
  if (!canManageLabels(actor)) return { ok: false, error: "notAllowed" };
  const parsed = labelInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "nameRequired" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("labels")
    .insert({ name: parsed.data.name, color: parsed.data.color, created_by: actor.id })
    .select("id")
    .single<{ id: string }>();
  if (error?.code === "23505") return { ok: false, error: "nameTaken" };
  if (error || !data) {
    console.error("Could not create label:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: data.id };
}

/** Renames a label or changes its colour (the same people who make labels). */
export async function updateLabel(
  actor: CurrentEmployee,
  labelId: string,
  raw: z.input<typeof labelInput>,
): Promise<LabelResult> {
  if (!canManageLabels(actor)) return { ok: false, error: "notAllowed" };
  if (!z.uuid().safeParse(labelId).success) return { ok: false, error: "notFound" };
  const parsed = labelInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "nameRequired" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("labels")
    .update({ name: parsed.data.name, color: parsed.data.color })
    .eq("id", labelId)
    .is("archived_at", null)
    .select("id");
  if (error?.code === "23505") return { ok: false, error: "nameTaken" };
  if (error) {
    console.error("Could not change label:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Hides a label from pickers and filters. Tasks keep it in their history. */
export async function archiveLabel(actor: CurrentEmployee, labelId: string): Promise<TaskResult> {
  if (!canManageLabels(actor)) return { ok: false, error: "notAllowed" };
  if (!z.uuid().safeParse(labelId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("labels")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", labelId)
    .is("archived_at", null)
    .select("id");
  if (error) {
    console.error("Could not archive label:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Puts a label on a task or takes it off (owner or anyone who manages the task). */
export async function setTaskLabel(
  actor: CurrentEmployee,
  taskId: string,
  labelId: string,
  on: boolean,
): Promise<TaskResult> {
  if (!z.uuid().safeParse(taskId).success || !z.uuid().safeParse(labelId).success) {
    return { ok: false, error: "notFound" };
  }
  const db = createServiceClient(actor.id);
  const task = await loadTaskFacts(db, taskId);
  if (!task) return { ok: false, error: "notFound" };
  if (!canUpdateTask(actor, task)) return { ok: false, error: "notAllowed" };

  if (on) {
    const { data: label } = await db
      .from("labels")
      .select("id")
      .eq("id", labelId)
      .is("archived_at", null)
      .maybeSingle();
    if (!label) return { ok: false, error: "notFound" };
    const { error } = await db
      .from("task_labels")
      .insert({ task_id: taskId, label_id: labelId, added_by: actor.id });
    // Already on the task: nothing to do.
    if (error && error.code !== "23505") {
      console.error("Could not add label:", error.message);
      return { ok: false, error: "generic" };
    }
    return { ok: true };
  }
  const { error } = await db
    .from("task_labels")
    .update({ removed_at: new Date().toISOString(), removed_by: actor.id })
    .eq("task_id", taskId)
    .eq("label_id", labelId)
    .is("removed_at", null);
  if (error) {
    console.error("Could not remove label:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

/** Watch a task (anyone who may see it) or stop watching. */
export async function setWatching(
  actor: CurrentEmployee,
  taskId: string,
  on: boolean,
): Promise<TaskResult> {
  if (!z.uuid().safeParse(taskId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  if (on) {
    const task = await loadTaskFacts(db, taskId);
    if (!task) return { ok: false, error: "notFound" };
    if (!canComment(actor, task, await loadSettings(db))) {
      return { ok: false, error: "notAllowed" };
    }
    const { error } = await db
      .from("task_watchers")
      .insert({ task_id: taskId, employee_id: actor.id });
    if (error && error.code !== "23505") {
      console.error("Could not watch task:", error.message);
      return { ok: false, error: "generic" };
    }
    return { ok: true };
  }
  const { error } = await db
    .from("task_watchers")
    .update({ removed_at: new Date().toISOString() })
    .eq("task_id", taskId)
    .eq("employee_id", actor.id)
    .is("removed_at", null);
  if (error) {
    console.error("Could not stop watching:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

const MAX_SAVED_VIEWS = 12;

/** Saves the current Tasks filters as a one-tap view (only for this person). */
export async function saveView(
  actor: CurrentEmployee,
  name: string,
  query: string,
): Promise<LabelResult> {
  const cleanName = name.trim().slice(0, 40);
  if (!cleanName) return { ok: false, error: "nameRequired" };
  const db = createServiceClient(actor.id);
  const { count } = await db
    .from("saved_views")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", actor.id)
    .is("removed_at", null);
  if ((count ?? 0) >= MAX_SAVED_VIEWS) return { ok: false, error: "notAllowed" };
  const { data, error } = await db
    .from("saved_views")
    .insert({ employee_id: actor.id, name: cleanName, query: cleanViewQuery(query) })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    console.error("Could not save view:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: data.id };
}

export async function removeView(actor: CurrentEmployee, viewId: string): Promise<TaskResult> {
  if (!z.uuid().safeParse(viewId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { error } = await db
    .from("saved_views")
    .update({ removed_at: new Date().toISOString() })
    .eq("id", viewId)
    .eq("employee_id", actor.id) // only your own
    .is("removed_at", null);
  if (error) {
    console.error("Could not remove view:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}
