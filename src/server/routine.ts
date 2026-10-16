import "server-only";
import { z } from "zod";
import { istDate } from "@/lib/dates";
import { canSetFor, canSetTeamRoutine, hasCompanyView } from "@/lib/permissions";
import { FREQUENCIES, periodKey } from "@/lib/routine";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { loadPeopleFacts } from "./people-facts";

/** Routine writes: zod → permission rules → service-role write naming the actor. */

export type RoutineError = "notAllowed" | "notFound" | "titleRequired" | "generic";
export type RoutineResult = { ok: true } | { ok: false; error: RoutineError };

export const routineInput = z
  .object({
    title: z.string().trim().min(1, "titleRequired").max(200),
    frequency: z.enum(FREQUENCIES),
    dueWeekday: z.number().int().min(1).max(6).nullable().default(null),
    dueDay: z.number().int().min(1).max(28).nullable().default(null),
    /** For one person (default: me) … */
    employeeId: z.uuid().nullable().default(null),
    /** … or for everyone in a team. */
    teamId: z.uuid().nullable().default(null),
  })
  .transform((v) => ({
    ...v,
    dueWeekday: v.frequency === "weekly" ? (v.dueWeekday ?? 1) : null,
    dueDay: v.frequency === "monthly" ? (v.dueDay ?? 1) : null,
  }));

export async function addRoutineItem(
  actor: CurrentEmployee,
  raw: z.input<typeof routineInput>,
): Promise<RoutineResult> {
  const parsed = routineInput.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message === "titleRequired" ? "titleRequired" : "generic",
    };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);

  let target: { employee_id: string | null; team_id: string | null };
  if (input.teamId) {
    if (!canSetTeamRoutine(actor, input.teamId)) return { ok: false, error: "notAllowed" };
    target = { employee_id: null, team_id: input.teamId };
  } else {
    const personId = input.employeeId ?? actor.id;
    const person = (await loadPeopleFacts(db, [personId])).get(personId);
    if (!person || !canSetFor(actor, person)) return { ok: false, error: "notAllowed" };
    target = { employee_id: person.id, team_id: null };
  }

  const { error } = await db.from("routine_items").insert({
    title: input.title,
    frequency: input.frequency,
    due_weekday: input.dueWeekday,
    due_day: input.dueDay,
    created_by: actor.id,
    ...target,
  });
  return error ? fail("add routine item", error.message) : { ok: true };
}

/** Stops an item (kept for history). The person it is for, its maker, or the team's HOD. */
export async function stopRoutineItem(
  actor: CurrentEmployee,
  itemId: string,
): Promise<RoutineResult> {
  if (!z.uuid().safeParse(itemId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: item } = await db
    .from("routine_items")
    .select("id, employee_id, team_id, created_by, archived_at")
    .eq("id", itemId)
    .maybeSingle<{
      id: string;
      employee_id: string | null;
      team_id: string | null;
      created_by: string;
      archived_at: string | null;
    }>();
  if (!item || item.archived_at) return { ok: false, error: "notFound" };

  let allowed = item.created_by === actor.id || item.employee_id === actor.id;
  if (!allowed && item.team_id) allowed = canSetTeamRoutine(actor, item.team_id);
  if (!allowed && item.employee_id) {
    const person = (await loadPeopleFacts(db, [item.employee_id])).get(item.employee_id);
    allowed = Boolean(person && canSetFor(actor, person));
  }
  if (!allowed) return { ok: false, error: "notAllowed" };

  const { error } = await db
    .from("routine_items")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", itemId);
  return error ? fail("stop routine item", error.message) : { ok: true };
}

/** Tick or untick my own routine item for its current period. */
export async function tickRoutine(
  actor: CurrentEmployee,
  itemId: string,
  done: boolean,
): Promise<RoutineResult> {
  if (!z.uuid().safeParse(itemId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: item } = await db
    .from("routine_items")
    .select("id, frequency, employee_id, team_id, archived_at")
    .eq("id", itemId)
    .maybeSingle<{
      id: string;
      frequency: (typeof FREQUENCIES)[number];
      employee_id: string | null;
      team_id: string | null;
      archived_at: string | null;
    }>();
  if (!item || item.archived_at) return { ok: false, error: "notFound" };
  const mine =
    item.employee_id === actor.id ||
    (item.team_id !== null && actor.teamIds.includes(item.team_id));
  if (!mine) return { ok: false, error: "notAllowed" };

  const { error } = await db.from("routine_checks").upsert(
    {
      item_id: item.id,
      employee_id: actor.id,
      period_key: periodKey(item.frequency, istDate()),
      done_at: done ? new Date().toISOString() : null,
    },
    { onConflict: "item_id,employee_id,period_key" },
  );
  return error ? fail("tick routine", error.message) : { ok: true };
}

/** Who may look at a team's routine report. */
export function canSeeTeamRoutine(actor: CurrentEmployee, teamId: string) {
  return hasCompanyView(actor) || actor.leadTeamIds.includes(teamId);
}

function fail(what: string, message?: string): { ok: false; error: RoutineError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
