import "server-only";
import { z } from "zod";
import { canSetFor } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { loadPeopleFacts } from "./people-facts";

/** Reminders ("followups"): remind me or someone I may give tasks to, once or repeating. */

export type ReminderError = "notAllowed" | "notFound" | "titleRequired" | "timeInvalid" | "generic";
export type ReminderResult = { ok: true } | { ok: false; error: ReminderError };

export const reminderInput = z.object({
  message: z.string().trim().min(1, "titleRequired").max(300),
  dueAt: z.iso.datetime({ offset: true }),
  employeeId: z.uuid().nullable().default(null),
  repeat: z.enum(["none", "daily", "weekly"]).default("none"),
  taskId: z.uuid().nullable().default(null),
});

export async function createReminder(
  actor: CurrentEmployee,
  raw: z.input<typeof reminderInput>,
): Promise<ReminderResult> {
  const parsed = reminderInput.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message === "titleRequired" ? "titleRequired" : "timeInvalid",
    };
  }
  const input = parsed.data;
  const due = new Date(input.dueAt).getTime();
  if (due < Date.now() - 60_000 || due > Date.now() + 366 * 86_400_000) {
    return { ok: false, error: "timeInvalid" };
  }

  const db = createServiceClient(actor.id);
  const personId = input.employeeId ?? actor.id;
  const person = (await loadPeopleFacts(db, [personId])).get(personId);
  if (!person || !canSetFor(actor, person)) return { ok: false, error: "notAllowed" };

  const { error } = await db.from("followups").insert({
    employee_id: person.id,
    created_by: actor.id,
    task_id: input.taskId,
    message: input.message,
    due_at: new Date(due).toISOString(),
    repeat: input.repeat,
  });
  return error ? fail("create reminder", error.message) : { ok: true };
}

/** The person reminded, or whoever set it, can cancel (kept, never deleted). */
export async function cancelReminder(actor: CurrentEmployee, id: string): Promise<ReminderResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("followups")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "pending")
    .or(`employee_id.eq.${actor.id},created_by.eq.${actor.id}`)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

export type ReminderRow = {
  id: string;
  message: string;
  dueAt: string;
  repeat: "none" | "daily" | "weekly";
  employeeId: string;
  createdBy: string | null;
  taskId: string | null;
};

/** Reminders still waiting that are for me or that I set. */
export async function loadMyReminders(limit = 100): Promise<ReminderRow[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("followups")
    .select("id, message, due_at, repeat, employee_id, created_by, task_id")
    .eq("status", "pending")
    .order("due_at")
    .limit(limit);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    message: r.message as string,
    dueAt: r.due_at as string,
    repeat: r.repeat as ReminderRow["repeat"],
    employeeId: r.employee_id as string,
    createdBy: r.created_by as string | null,
    taskId: r.task_id as string | null,
  }));
}

function fail(what: string, message?: string): { ok: false; error: ReminderError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
