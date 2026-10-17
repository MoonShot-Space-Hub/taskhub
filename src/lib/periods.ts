/** History periods as India dates ("YYYY-MM-DD", both ends included). */
import { addDays, istDate, startOfWeek } from "./dates.ts";

export const PERIODS = ["last_week", "this_week", "last_month", "this_month", "custom"] as const;
export type Period = (typeof PERIODS)[number];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function monthEnd(date: string) {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

/** The dates a period covers. Custom ranges are checked and capped at one year. */
export function periodRange(
  period: Period,
  today: string = istDate(),
  custom?: { from?: string; to?: string },
): { from: string; to: string } {
  switch (period) {
    case "this_week":
      return { from: startOfWeek(today), to: today };
    case "last_week": {
      const monday = addDays(startOfWeek(today), -7);
      return { from: monday, to: addDays(monday, 6) };
    }
    case "this_month":
      return { from: monthStart(today), to: today };
    case "last_month": {
      const end = addDays(monthStart(today), -1);
      return { from: monthStart(end), to: monthEnd(end) };
    }
    case "custom": {
      let from = custom?.from && DATE.test(custom.from) ? custom.from : addDays(today, -30);
      let to = custom?.to && DATE.test(custom.to) ? custom.to : today;
      if (to > today) to = today;
      if (from > to) [from, to] = [to, from];
      if (from < addDays(to, -366)) from = addDays(to, -366);
      return { from, to };
    }
  }
}

export function isPeriod(value: unknown): value is Period {
  return typeof value === "string" && (PERIODS as readonly string[]).includes(value);
}
