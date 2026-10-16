/**
 * Repeating tasks: when one is marked Done, the next one is made with the next due
 * date. Offices work Monday–Saturday, so a daily task never lands on a Sunday.
 * A task finished late does not create a "next" one that is already overdue.
 */
import { addDays, weekday } from "../dates.ts";

export const REPEATS = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof REPEATS)[number];

function addMonth(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const nextMonth = m === 12 ? 1 : m + 1;
  const year = m === 12 ? y + 1 : y;
  const lastDay = new Date(Date.UTC(year, nextMonth, 0)).getUTCDate();
  return `${year}-${String(nextMonth).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

function step(repeat: Exclude<Repeat, "none">, date: string): string {
  if (repeat === "weekly") return addDays(date, 7);
  if (repeat === "monthly") return addMonth(date);
  const next = addDays(date, 1);
  return weekday(next) === 0 ? addDays(next, 1) : next; // skip Sunday
}

/** The due date of the next copy, or null when the task does not repeat. */
export function nextDueDate(repeat: Repeat, dueDate: string, today: string): string | null {
  if (repeat === "none") return null;
  let next = step(repeat, dueDate);
  for (let i = 0; next < today && i < 1000; i++) next = step(repeat, next);
  return next;
}
