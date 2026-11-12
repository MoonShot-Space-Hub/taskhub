import { addDays, istDate } from "./dates";

/**
 * AI reports (Version 2.6): the numbers are worked out here from the tasks (never by
 * the AI); the AI only writes them up in plain words.
 */

export const REPORT_PERIODS = ["last7", "thisMonth", "lastMonth"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const REPORT_SCOPES = ["me", "team", "company"] as const;
export type ReportScope = (typeof REPORT_SCOPES)[number];

/** India dates, both ends included. */
export function periodRange(period: ReportPeriod, today: string): { start: string; end: string } {
  if (period === "last7") return { start: addDays(today, -6), end: today };
  const [y, m] = today.split("-").map(Number) as [number, number];
  const first = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;
  if (period === "thisMonth") return { start: first(y, m), end: today };
  const start = m === 1 ? first(y - 1, 12) : first(y, m - 1);
  return { start, end: addDays(first(y, m), -1) };
}

export type ReportTask = {
  code: string;
  title: string;
  status: string;
  dueDate: string;
  doneAt: string | null;
  createdAt: string;
  ownerId: string;
  blocker: string | null;
};

const OPEN = (status: string) => status !== "done" && status !== "cancelled";
const doneDay = (t: ReportTask) => (t.doneAt ? istDate(new Date(t.doneAt)) : null);

export type ReportNumbers = {
  period: { start: string; end: string };
  created: number;
  done: number;
  doneOnTime: number;
  onTimePercent: number | null;
  openNow: number;
  overdueNow: number;
  blockedNow: number;
  doneList: { code: string; title: string; day: string }[];
  overdueList: { code: string; title: string; due: string; daysLate: number }[];
  blockedList: { code: string; title: string; blocker: string }[];
  people: { id: string; done: number; open: number; overdue: number }[];
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Everything the report says, from the tasks in scope. Lists are kept short. */
export function summarizeTasks(
  tasks: readonly ReportTask[],
  range: { start: string; end: string },
  today: string,
): ReportNumbers {
  const inRange = (day: string | null) => day !== null && day >= range.start && day <= range.end;
  const done = tasks.filter((t) => t.status === "done" && inRange(doneDay(t)));
  const doneOnTime = done.filter((t) => (doneDay(t) ?? "") <= t.dueDate).length;
  const open = tasks.filter((t) => OPEN(t.status));
  const overdue = open.filter((t) => t.dueDate < today);
  const blocked = open.filter((t) => t.status === "blocked" || t.status === "on_hold");

  const people = new Map<string, { id: string; done: number; open: number; overdue: number }>();
  const row = (id: string) => {
    if (!people.has(id)) people.set(id, { id, done: 0, open: 0, overdue: 0 });
    return people.get(id)!;
  };
  for (const t of done) row(t.ownerId).done++;
  for (const t of open) row(t.ownerId).open++;
  for (const t of overdue) row(t.ownerId).overdue++;

  return {
    period: range,
    created: tasks.filter((t) => inRange(istDate(new Date(t.createdAt)))).length,
    done: done.length,
    doneOnTime,
    onTimePercent: done.length ? Math.round((doneOnTime / done.length) * 100) : null,
    openNow: open.length,
    overdueNow: overdue.length,
    blockedNow: blocked.length,
    doneList: done
      .map((t) => ({ code: t.code, title: t.title, day: doneDay(t)! }))
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 25),
    overdueList: overdue
      .map((t) => ({
        code: t.code,
        title: t.title,
        due: t.dueDate,
        daysLate: daysBetween(t.dueDate, today),
      }))
      .sort((a, b) => b.daysLate - a.daysLate)
      .slice(0, 20),
    blockedList: blocked
      .map((t) => ({ code: t.code, title: t.title, blocker: (t.blocker ?? "").slice(0, 200) }))
      .slice(0, 10),
    people: [...people.values()]
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || b.done - a.done)
      .slice(0, 30),
  };
}
