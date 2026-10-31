/**
 * Date + time helpers for reminders and meetings. Everything is India time
 * (Asia/Kolkata, UTC+05:30, no daylight saving).
 */
import { addDays, istDate } from "./dates.ts";
import { isWorkingDay, type WorkCalendar } from "./workdays.ts";

const IST_OFFSET_MS = 330 * 60_000;

/** "2026-10-16" + "16:30" (India) → ISO instant. */
export function istToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}

/** ISO instant → India date and "HH:MM". */
export function isoToIst(iso: string): { date: string; time: string } {
  const shifted = new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** Next time a repeating reminder rings. Daily rings on working days only (Mon–Fri + calendar). */
export function nextRepeat(
  iso: string,
  repeat: "none" | "daily" | "weekly",
  now = new Date(),
  calendar: WorkCalendar = {},
) {
  if (repeat === "none") return null;
  const { date, time } = isoToIst(iso);
  let next = date;
  for (let i = 0; i < 1000; i += 1) {
    next = addDays(next, repeat === "weekly" ? 7 : 1);
    if (repeat === "daily" && !isWorkingDay(next, calendar)) continue;
    if (istToIso(next, time) > now.toISOString()) break;
  }
  return istToIso(next, time);
}

/**
 * The same India time one week or one month later (repeating meetings). A month later
 * keeps the day, or the month's last day: 31 Jan → 28 Feb, never 3 Mar.
 */
export function nextMeetingTime(iso: string, repeat: "weekly" | "monthly"): string {
  const { date, time } = isoToIst(iso);
  if (repeat === "weekly") return istToIso(addDays(date, 7), time);
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const year = m === 12 ? y + 1 : y;
  const month = m === 12 ? 1 : m + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return istToIso(
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    time,
  );
}

/** The quick choices on "Remind me": in 1 hour · today 6 pm · tomorrow 10 am. */
export function reminderChips(now = new Date()) {
  const today = istDate(now);
  const inOneHour = new Date(now.getTime() + 3_600_000);
  inOneHour.setUTCSeconds(0, 0);
  const evening = istToIso(today, "18:00");
  return {
    inOneHour: inOneHour.toISOString(),
    thisEvening: evening > now.toISOString() ? evening : null,
    tomorrowMorning: istToIso(addDays(today, 1), "10:00"),
  };
}
