/**
 * Analytics (Version 2.0): numbers for the Analytics page, worked out from task rows the
 * database returned (so every number comes from SQL data, never from AI). Pure helpers.
 */
import { addDays, startOfWeek } from "./dates.ts";
import { doneDate, isDoneOnTime, isOpen, isOverdue, type TaskRow } from "./tasks/model.ts";

export type WeekPoint = { weekStart: string; done: number; onTime: number; created: number };

/** Done / on time / new tasks per week, oldest first, ending with this week. */
export function weeklyTrend(tasks: TaskRow[], today: string, weeks = 8): WeekPoint[] {
  const thisWeek = startOfWeek(today);
  return Array.from({ length: weeks }, (_, i) => {
    const weekStart = addDays(thisWeek, -7 * (weeks - 1 - i));
    const weekEnd = addDays(weekStart, 7);
    const inWeek = (d: string | null) => d !== null && d >= weekStart && d < weekEnd;
    const done = tasks.filter((t) => t.status === "done" && inWeek(doneDate(t)));
    return {
      weekStart,
      done: done.length,
      onTime: done.filter(isDoneOnTime).length,
      created: tasks.filter((t) => inWeek(t.createdAt.slice(0, 10))).length,
    };
  });
}

export type GroupRow = {
  id: string;
  open: number;
  overdue: number;
  blocked: number;
  doneThisWeek: number;
  /** % of tasks finished in the last 4 weeks that were on time; null when none. */
  onTimePct: number | null;
};

/** Counts per team or per person (`keyOf` picks the group of a task). */
export function groupRows(
  tasks: TaskRow[],
  today: string,
  keyOf: (t: TaskRow) => string,
): GroupRow[] {
  const weekStart = startOfWeek(today);
  const fourWeeksAgo = addDays(weekStart, -21);
  const groups = new Map<string, TaskRow[]>();
  for (const t of tasks) {
    const key = keyOf(t);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.entries()]
    .map(([id, list]) => {
      const recent = list.filter((t) => t.status === "done" && (doneDate(t) ?? "") >= fourWeeksAgo);
      return {
        id,
        open: list.filter(isOpen).length,
        overdue: list.filter((t) => isOverdue(t, today)).length,
        blocked: list.filter((t) => t.status === "blocked" || t.status === "on_hold").length,
        doneThisWeek: list.filter((t) => t.status === "done" && (doneDate(t) ?? "") >= weekStart)
          .length,
        onTimePct: recent.length
          ? Math.round((recent.filter(isDoneOnTime).length / recent.length) * 100)
          : null,
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.open - a.open);
}

/** How many open tasks are late by 1–2, 3–7, 8–30 and more than 30 days. */
export function lateBuckets(tasks: TaskRow[], today: string) {
  const buckets = { "1-2": 0, "3-7": 0, "8-30": 0, "30+": 0 };
  for (const t of tasks) {
    if (!isOverdue(t, today)) continue;
    const days = Math.round((Date.parse(today) - Date.parse(t.dueDate)) / 86_400_000);
    if (days <= 2) buckets["1-2"] += 1;
    else if (days <= 7) buckets["3-7"] += 1;
    else if (days <= 30) buckets["8-30"] += 1;
    else buckets["30+"] += 1;
  }
  return buckets;
}
