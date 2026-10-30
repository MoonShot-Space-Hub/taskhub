/**
 * Project Timeline (Gantt, Version 1.4): bars from a start date to an end date on a
 * day grid. Pure helpers (India dates "YYYY-MM-DD"), no drawing here.
 */
import { addDays } from "./dates.ts";

/** The longest stretch shown at once, so one wrong date cannot make a mile-wide chart. */
export const MAX_DAYS = 180;

export type Span = { start: string | null; end: string | null };

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** A span with a missing start or end uses the other date (a one-day bar). */
export function solid(span: Span): { start: string; end: string } | null {
  const start = span.start ?? span.end;
  const end = span.end ?? span.start;
  if (!start || !end) return null;
  return end < start ? { start: end, end: start } : { start, end };
}

/** First and last day shown: every bar and today, with two days of room on each side. */
export function timelineRange(spans: Span[], today: string): { from: string; to: string } {
  let from = today;
  let to = today;
  for (const s of spans) {
    const bar = solid(s);
    if (!bar) continue;
    if (bar.start < from) from = bar.start;
    if (bar.end > to) to = bar.end;
  }
  from = addDays(from, -2);
  to = addDays(to, 2);
  if (daysBetween(from, to) + 1 > MAX_DAYS) {
    // Too long: keep the part around today.
    const start = addDays(today, -30);
    from = start < from ? from : start;
    to = addDays(from, MAX_DAYS - 1);
  }
  return { from, to };
}

/** Where a bar sits: first column (0 = `from`) and how many day columns, cut to the range. */
export function barOf(
  span: Span,
  range: { from: string; to: string },
): { offset: number; length: number } | null {
  const bar = solid(span);
  if (!bar || bar.end < range.from || bar.start > range.to) return null;
  const start = bar.start < range.from ? range.from : bar.start;
  const end = bar.end > range.to ? range.to : bar.end;
  return { offset: daysBetween(range.from, start), length: daysBetween(start, end) + 1 };
}
