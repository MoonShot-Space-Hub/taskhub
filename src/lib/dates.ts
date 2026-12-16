/**
 * India time (Asia/Kolkata) helpers. Business dates — due dates, "today", "this week" —
 * are always India dates, whatever the server's or phone's own time zone is.
 * Dates are plain "YYYY-MM-DD" strings, which compare correctly as text.
 */

export const IST_TIME_ZONE = "Asia/Kolkata";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The India date ("YYYY-MM-DD") at the given instant. */
export function istDate(instant: Date = new Date()): string {
  return isoDateFormatter.format(instant);
}

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday, for a "YYYY-MM-DD" date. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Monday" … "Sunday" for a "YYYY-MM-DD" date (English, for AI prompts). */
export function dayName(date: string): string {
  return DAY_NAMES[weekday(date)] ?? "";
}

/** Monday of the week containing `date` (weeks start on Monday in India offices). */
export function startOfWeek(date: string): string {
  return addDays(date, -((weekday(date) + 6) % 7));
}

/** The three quick choices on the "By when" field. */
export function dueDateChips(now: Date = new Date()) {
  const today = istDate(now);
  return { today, tomorrow: addDays(today, 1), inAWeek: addDays(today, 7) };
}

/**
 * A new task may be dated up to this many days back (owner, 2026-11-16: people forget to
 * add work on the day). Moving an existing task's date still can't go into the past.
 */
export const BACKDATE_DAYS = 15;

/** The earliest date a new task may have. */
export function earliestNewTaskDate(now: Date = new Date()): string {
  return addDays(istDate(now), -BACKDATE_DAYS);
}

export function isOverdue(dueDate: string, now: Date = new Date()): boolean {
  return dueDate < istDate(now);
}

/**
 * Working days (Mon–Sat) after `from` up to and including `to`. Used for
 * "2 working days without an update" escalations.
 */
export function workingDaysBetween(from: string, to: string): number {
  let count = 0;
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) {
    if (weekday(d) !== 0) count += 1;
  }
  return count;
}

/** True when the time is more than `days` days ago (or missing). */
export function olderThanDays(iso: string | null, days: number, now: Date = new Date()): boolean {
  if (!iso) return true;
  return now.getTime() - new Date(iso).getTime() > days * 86_400_000;
}

/** Hour and minute in India at the given instant, e.g. for "Good morning". */
export function istHour(instant: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: IST_TIME_ZONE, hour: "2-digit", hour12: false })
      .format(instant)
      .slice(0, 2),
  );
}

/** "HH:MM" (24-hour) in India at the given instant — a stats template's open / close time. */
export function istTime(instant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instant);
}

/** "today" / "yesterday" / null for a moment, in the viewer's own time zone (chat labels). */
export function relativeDay(iso: string, now: Date = new Date()): "today" | "yesterday" | null {
  const d = new Date(iso).toDateString();
  if (d === now.toDateString()) return "today";
  if (d === new Date(now.getTime() - 86_400_000).toDateString()) return "yesterday";
  return null;
}

/** Milliseconds now (one place, so screens stay easy to test). */
export function nowMs(): number {
  return Date.now();
}
