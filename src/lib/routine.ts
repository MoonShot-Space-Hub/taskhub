/**
 * Routine: daily / weekly / monthly items that reset by themselves. Pure helpers,
 * India dates ("YYYY-MM-DD"). Offices work Monday–Saturday.
 */
import { addDays, startOfWeek, weekday } from "./dates.ts";

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export type RoutineRule = {
  frequency: Frequency;
  /** Weekly: 1 = Monday … 6 = Saturday. */
  dueWeekday: number | null;
  /** Monthly: day of the month, 1–28. */
  dueDay: number | null;
};

/** The period a tick belongs to: the day, the week's Monday, or "YYYY-MM". */
export function periodKey(frequency: Frequency, date: string): string {
  if (frequency === "daily") return date;
  if (frequency === "weekly") return startOfWeek(date);
  return date.slice(0, 7);
}

/** The period before the one containing `date` (Saturday before a Monday for daily). */
export function previousPeriodKey(frequency: Frequency, date: string): string {
  if (frequency === "daily") {
    const prev = addDays(date, -1);
    return weekday(prev) === 0 ? addDays(prev, -1) : prev;
  }
  if (frequency === "weekly") return addDays(startOfWeek(date), -7);
  const [y, m] = date.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Daily items show Monday–Saturday; weekly and monthly ones show all period long. */
export function showsOn(frequency: Frequency, date: string): boolean {
  return frequency !== "daily" || weekday(date) !== 0;
}

/** The day this period's item should be done by. */
export function dueDateInPeriod(rule: RoutineRule, date: string): string {
  if (rule.frequency === "daily") return date;
  if (rule.frequency === "weekly") return addDays(startOfWeek(date), (rule.dueWeekday ?? 1) - 1);
  return `${date.slice(0, 7)}-${String(rule.dueDay ?? 1).padStart(2, "0")}`;
}

/** Is a routine item (made at `createdOn`) already running in the period of `date`? */
export function startedBy(frequency: Frequency, createdOn: string, date: string): boolean {
  return periodKey(frequency, createdOn) <= periodKey(frequency, date);
}
