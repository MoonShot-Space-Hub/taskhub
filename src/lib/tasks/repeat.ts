/**
 * Repeating tasks: when one is marked Done, the next one is made with the next due
 * date. A daily task lands on the next working day (Mon–Fri, plus the work calendar's
 * working Saturdays and minus its holidays).
 * A task finished late does not create a "next" one that is already overdue.
 */
import { addDays } from "../dates.ts";
import { nextWorkingDay, type WorkCalendar } from "../workdays.ts";

export const REPEATS = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];

function addMonth(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const nextMonth = m === 12 ? 1 : m + 1;
  const year = m === 12 ? y + 1 : y;
  const lastDay = new Date(Date.UTC(year, nextMonth, 0)).getUTCDate();
  return `${year}-${String(nextMonth).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

function step(repeat: Exclude<Repeat, "none">, date: string, calendar: WorkCalendar): string {
  if (repeat === "weekly") return addDays(date, 7);
  if (repeat === "monthly") return addMonth(date);
  return nextWorkingDay(addDays(date, 1), calendar);
}

/** The due date of the next copy, or null when the task does not repeat. */
export function nextDueDate(
  repeat: Repeat,
  dueDate: string,
  today: string,
  calendar: WorkCalendar = {},
): string | null {
  if (repeat === "none") return null;
  let next = step(repeat, dueDate, calendar);
  for (let i = 0; next < today && i < 1000; i++) next = step(repeat, next, calendar);
  return next;
}
