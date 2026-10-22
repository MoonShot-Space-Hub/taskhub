import { addDays, weekday } from "./dates";

/**
 * Working days (owner, 2026-10-22): Monday–Friday work; Saturday and Sunday off — unless
 * the work calendar marks a day: "working" (e.g. a working Saturday) or "holiday".
 * `calendar` maps "2026-11-01" → "working" | "holiday" | "normal" (normal = default).
 */
export type DayKind = "working" | "holiday" | "normal";
export type WorkCalendar = Record<string, DayKind>;

export function isWorkingDay(date: string, calendar: WorkCalendar = {}): boolean {
  const mark = calendar[date];
  if (mark === "working") return true;
  if (mark === "holiday") return false;
  const day = weekday(date);
  return day !== 0 && day !== 6;
}

/** NOD: working days from start to end, both counted. */
export function workingDaysInclusive(
  start: string | null,
  end: string | null,
  calendar: WorkCalendar = {},
): number | null {
  if (!start || !end || end < start) return null;
  let count = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) if (isWorkingDay(d, calendar)) count += 1;
  return count;
}

/** The first working day on or after `date`. */
export function nextWorkingDay(date: string, calendar: WorkCalendar = {}): string {
  let d = date;
  for (let i = 0; i < 60 && !isWorkingDay(d, calendar); i += 1) d = addDays(d, 1);
  return d;
}

/** "Tomorrow" and "In a week" land on working days. */
export function workingDueChips(today: string, calendar: WorkCalendar = {}) {
  return {
    today,
    tomorrow: nextWorkingDay(addDays(today, 1), calendar),
    inAWeek: nextWorkingDay(addDays(today, 7), calendar),
  };
}
