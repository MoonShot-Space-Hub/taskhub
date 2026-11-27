/**
 * Task shapes and pure helpers (grouping, filters, dashboard numbers). No database
 * access here, so it is easy to test. Dates are India dates ("YYYY-MM-DD").
 */
import { addDays, istDate, startOfWeek } from "../dates.ts";
import type { Repeat } from "./repeat.ts";

export const TASK_STATUSES = [
  "not_started",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ["low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

// Task vs Record (owner, 2026-11-27): a tag on the Manager's team-assign form —
// "task" needs doing, "record" is just being shared/kept. Every other way of
// making a task defaults to "task" and never shows this choice.
export const TASK_KINDS = ["task", "record"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const OPEN_STATUSES: TaskStatus[] = ["not_started", "in_progress", "blocked", "on_hold"];

export type TaskRow = {
  id: string;
  code: string;
  title: string;
  ownerId: string;
  createdById: string;
  teamId: string;
  dueDate: string;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  blocker: string;
  doneAt: string | null;
  createdAt: string;
  lastUpdateAt: string;
  stepsTotal: number;
  stepsDone: number;
  repeat: Repeat;
  /** Start date (project sub tasks; optional for other tasks). */
  startDate?: string | null;
  /** An old automatic name ("Task for Priya – 20 Nov") outside a project: ask for a name. */
  needsName?: boolean;
  /** Labels on the task (only filled where a screen shows them). */
  labelIds?: string[];
  kind: TaskKind;
};

export type Label = { id: string; name: string; color: string };

export const isOpen = (t: Pick<TaskRow, "status">) => OPEN_STATUSES.includes(t.status);
export const isOverdue = (t: Pick<TaskRow, "status" | "dueDate">, today: string) =>
  isOpen(t) && t.dueDate < today;

/** India date on which a task was finished. */
export function doneDate(t: Pick<TaskRow, "doneAt">): string | null {
  return t.doneAt ? istDate(new Date(t.doneAt)) : null;
}

export const isDoneOnTime = (t: Pick<TaskRow, "status" | "doneAt" | "dueDate">) =>
  t.status === "done" && (doneDate(t) ?? "9999") <= t.dueDate;

// ---------------------------------------------------------------------------
// Task list: chips and groups
// ---------------------------------------------------------------------------

export const SHOW_FILTERS = ["open", "overdue", "blocked", "finished"] as const;
export type ShowFilter = (typeof SHOW_FILTERS)[number];

export function matchesShow(t: TaskRow, show: ShowFilter, today: string): boolean {
  switch (show) {
    case "open":
      return isOpen(t);
    case "overdue":
      return isOverdue(t, today);
    case "blocked":
      return t.status === "blocked" || t.status === "on_hold";
    case "finished":
      return t.status === "done" || t.status === "cancelled";
  }
}

/** A task this person gave to someone else (owner, 2026-11-23: "see if my friend did it"). */
export const isGivenBy = (t: Pick<TaskRow, "ownerId" | "createdById">, giverId: string) =>
  t.createdById === giverId && t.ownerId !== giverId;

/** Numbers on top of "I gave": how many are open, late, blocked and finished. */
export function givenSummary(tasks: TaskRow[], today: string) {
  return {
    open: tasks.filter((t) => matchesShow(t, "open", today)).length,
    overdue: tasks.filter((t) => matchesShow(t, "overdue", today)).length,
    blocked: tasks.filter((t) => matchesShow(t, "blocked", today)).length,
    done: tasks.filter((t) => matchesShow(t, "finished", today)).length,
  };
}

export const GROUPS = ["overdue", "today", "blocked", "week", "later", "finished"] as const;
export type Group = (typeof GROUPS)[number];

/** Overdue · Due today · Blocked/on hold · Next 7 days · Later · Finished. */
export function groupOf(t: TaskRow, today: string): Group {
  if (!isOpen(t)) return "finished";
  if (t.dueDate < today) return "overdue";
  if (t.status === "blocked" || t.status === "on_hold") return "blocked";
  if (t.dueDate === today) return "today";
  if (t.dueDate <= addDays(today, 7)) return "week";
  return "later";
}

export function groupTasks(tasks: TaskRow[], today: string): { group: Group; tasks: TaskRow[] }[] {
  const order: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return GROUPS.map((group) => ({
    group,
    tasks: tasks
      .filter((t) => groupOf(t, today) === group)
      .sort((a, b) =>
        group === "finished"
          ? (b.doneAt ?? b.lastUpdateAt).localeCompare(a.doneAt ?? a.lastUpdateAt)
          : a.dueDate.localeCompare(b.dueDate) || order[a.priority] - order[b.priority],
      ),
  })).filter((g) => g.tasks.length > 0);
}

// ---------------------------------------------------------------------------
// Dashboard numbers (computed from rows the database returned)
// ---------------------------------------------------------------------------

export type Counts = {
  open: number;
  dueToday: number;
  overdue: number;
  blocked: number;
  doneThisWeek: number;
  doneLastWeek: number;
  /** % of tasks finished this week that were on time; null when none finished. */
  onTimeThisWeek: number | null;
  onTimeLastWeek: number | null;
};

export function countTasks(tasks: TaskRow[], today: string): Counts {
  const weekStart = startOfWeek(today);
  const lastWeekStart = addDays(weekStart, -7);
  const inWeek = (t: TaskRow, from: string) => {
    const d = doneDate(t);
    return t.status === "done" && d !== null && d >= from && d < addDays(from, 7);
  };
  const thisWeek = tasks.filter((t) => inWeek(t, weekStart));
  const lastWeek = tasks.filter((t) => inWeek(t, lastWeekStart));
  const pct = (list: TaskRow[]) =>
    list.length === 0 ? null : Math.round((list.filter(isDoneOnTime).length / list.length) * 100);

  return {
    open: tasks.filter(isOpen).length,
    dueToday: tasks.filter((t) => isOpen(t) && t.dueDate === today).length,
    overdue: tasks.filter((t) => isOverdue(t, today)).length,
    blocked: tasks.filter((t) => t.status === "blocked" || t.status === "on_hold").length,
    doneThisWeek: thisWeek.length,
    doneLastWeek: lastWeek.length,
    onTimeThisWeek: pct(thisWeek),
    onTimeLastWeek: pct(lastWeek),
  };
}

/** Overdue and blocked tasks, worst first (most days late, then blocked). */
export function needsAttention(tasks: TaskRow[], today: string, limit = 8): TaskRow[] {
  return tasks
    .filter((t) => isOverdue(t, today) || t.status === "blocked")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, limit);
}

/**
 * The riskiest rows (teams, people, anything counted by overdue + blocked), worst
 * first. Team-level only — never an individual task (owner, 2026-11-26: management
 * should never see a single task's due date, only team/project progress).
 */
export function topRisksOf<T extends { overdue: number; blocked: number }>(
  rows: T[],
  limit = 10,
): T[] {
  return rows
    .filter((r) => r.overdue > 0 || r.blocked > 0)
    .sort((a, b) => b.overdue + b.blocked - (a.overdue + a.blocked))
    .slice(0, limit);
}

export function byKey<K extends string>(tasks: TaskRow[], key: (t: TaskRow) => K) {
  const map = new Map<K, TaskRow[]>();
  for (const t of tasks) {
    const k = key(t);
    map.set(k, [...(map.get(k) ?? []), t]);
  }
  return map;
}
