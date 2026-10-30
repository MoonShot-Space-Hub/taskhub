import { addDays, istDate, startOfWeek, weekday } from "./dates";

/** Calendar views: one day, one week (Mon–Sun), or a month shown in full weeks. */
export type View = "day" | "week" | "month";
export const VIEWS: View[] = ["day", "week", "month"];

/** "2026-10-29" → first day of that month, and of the month `delta` months away. */
export function monthStart(date: string, delta = 0) {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

/** Days shown for a view: one day · Mon–Sun · the whole month in full weeks. */
export function daysFor(view: View, date: string) {
  if (view === "day") return [date];
  if (view === "week") {
    const monday = startOfWeek(date);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }
  const first = monthStart(date);
  const last = addDays(monthStart(date, 1), -1);
  const days: string[] = [];
  for (let d = startOfWeek(first); d <= last || weekday(d) !== 1; d = addDays(d, 1)) {
    days.push(d);
  }
  return days;
}

/**
 * The calendar day a task sits on: the India day it was finished for done tasks
 * (so the calendar shows what was done that day), otherwise its due date.
 */
export function calendarDayOf(task: { status: string; dueDate: string; doneAt: string | null }) {
  return task.status === "done" && task.doneAt ? istDate(new Date(task.doneAt)) : task.dueDate;
}
