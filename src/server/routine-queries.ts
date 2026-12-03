import "server-only";
import { cache } from "react";
import { istDate } from "@/lib/dates";
import {
  dueDateInPeriod,
  periodKey,
  previousPeriodKey,
  showsOn,
  startedBy,
  type Frequency,
} from "@/lib/routine";
import { createSessionClient } from "@/lib/supabase/server";
import type { DirectoryPerson } from "./directory";

/** Routine reads go through the signed-in person's session (Row Level Security). */

export type RoutineItem = {
  id: string;
  title: string;
  frequency: Frequency;
  dueWeekday: number | null;
  dueDay: number | null;
  employeeId: string | null;
  teamId: string | null;
  createdBy: string;
  createdOn: string;
};

type ItemRow = {
  id: string;
  title: string;
  frequency: Frequency;
  due_weekday: number | null;
  due_day: number | null;
  employee_id: string | null;
  team_id: string | null;
  created_by: string;
  created_at: string;
};

const toItem = (r: ItemRow): RoutineItem => ({
  id: r.id,
  title: r.title,
  frequency: r.frequency,
  dueWeekday: r.due_weekday,
  dueDay: r.due_day,
  employeeId: r.employee_id,
  teamId: r.team_id,
  createdBy: r.created_by,
  createdOn: istDate(new Date(r.created_at)),
});

const ITEM_COLUMNS =
  "id, title, frequency, due_weekday, due_day, employee_id, team_id, created_by, created_at";

const appliesTo = (item: RoutineItem, personId: string, teamIds: readonly string[]) =>
  item.employeeId === personId || (item.teamId !== null && teamIds.includes(item.teamId));

export type MyRoutineItem = RoutineItem & { done: boolean; dueDate: string; late: boolean };

/**
 * My routine for today: daily items (Mon–Sat), this week's and this month's.
 *
 * Reviewed during PR-09's cache() concurrency audit (2026-12-03) and left cached:
 * unlike the other person-specific loaders fixed in that same pass, this one takes the
 * employee's own id as an explicit argument rather than reading it from the session
 * internally — React's cache() keys its memoization on the exact arguments passed, so
 * even on a Cloudflare Workers isolate where cache()'s per-request scoping isn't
 * reliable, two different people's calls (different `meId`) can never collide on the
 * same cache entry. Safe by construction, not by luck.
 */
export const loadMyRoutine = cache(
  async (meId: string, teamIds: readonly string[]): Promise<MyRoutineItem[]> => {
    const today = istDate();
    const supabase = await createSessionClient();
    const filters = [`employee_id.eq.${meId}`];
    if (teamIds.length) filters.push(`team_id.in.(${teamIds.join(",")})`);
    const [{ data: items }, { data: checks }] = await Promise.all([
      supabase
        .from("routine_items")
        .select(ITEM_COLUMNS)
        .is("archived_at", null)
        .or(filters.join(","))
        .order("created_at"),
      supabase
        .from("routine_checks")
        .select("item_id, period_key, done_at")
        .eq("employee_id", meId)
        .in("period_key", [
          periodKey("daily", today),
          periodKey("weekly", today),
          periodKey("monthly", today),
        ]),
    ]);
    const done = new Set(
      (checks ?? []).filter((c) => c.done_at).map((c) => `${c.item_id}:${c.period_key}`),
    );
    const order: Record<Frequency, number> = { daily: 0, weekly: 1, monthly: 2 };
    return ((items ?? []) as ItemRow[])
      .map(toItem)
      .filter((i) => appliesTo(i, meId, teamIds) && showsOn(i.frequency, today))
      .map((i) => {
        const isDone = done.has(`${i.id}:${periodKey(i.frequency, today)}`);
        const dueDate = dueDateInPeriod(i, today);
        return { ...i, done: isDone, dueDate, late: !isDone && dueDate < today };
      })
      .sort((a, b) => order[a.frequency] - order[b.frequency]);
  },
);

/** Every routine item this person may manage or see (for the Routine page). */
export async function loadRoutineItems(): Promise<RoutineItem[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("routine_items")
    .select(ITEM_COLUMNS)
    .is("archived_at", null)
    .order("created_at");
  return ((data ?? []) as ItemRow[]).map(toItem);
}

export type PersonRoutine = {
  personId: string;
  done: number;
  total: number;
  /** Daily items not ticked on the last working day. */
  missedYesterday: string[];
};

/** For HODs and leaders: each person's routine today, and what they missed yesterday. */
export async function loadTeamRoutine(people: DirectoryPerson[]): Promise<PersonRoutine[]> {
  if (people.length === 0) return [];
  const today = istDate();
  const yesterday = previousPeriodKey("daily", today);
  const supabase = await createSessionClient();
  const ids = people.map((p) => p.id);
  const [{ data: items }, { data: checks }] = await Promise.all([
    supabase.from("routine_items").select(ITEM_COLUMNS).is("archived_at", null),
    supabase
      .from("routine_checks")
      .select("item_id, employee_id, period_key, done_at")
      .in("employee_id", ids)
      .in("period_key", [
        periodKey("daily", today),
        yesterday,
        periodKey("weekly", today),
        periodKey("monthly", today),
      ]),
  ]);
  const all = ((items ?? []) as ItemRow[]).map(toItem);
  const done = new Set(
    (checks ?? [])
      .filter((c) => c.done_at)
      .map((c) => `${c.employee_id}:${c.item_id}:${c.period_key}`),
  );

  return people.map((p) => {
    const teamIds = [p.mainTeamId, ...p.extraTeamIds];
    const mine = all.filter((i) => appliesTo(i, p.id, teamIds));
    const now = mine.filter((i) => showsOn(i.frequency, today));
    return {
      personId: p.id,
      total: now.length,
      done: now.filter((i) => done.has(`${p.id}:${i.id}:${periodKey(i.frequency, today)}`)).length,
      missedYesterday: mine
        .filter(
          (i) =>
            i.frequency === "daily" &&
            startedBy("daily", i.createdOn, yesterday) &&
            !done.has(`${p.id}:${i.id}:${yesterday}`),
        )
        .map((i) => i.title),
    };
  });
}
