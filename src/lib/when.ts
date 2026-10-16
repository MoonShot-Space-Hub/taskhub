/**
 * Date + time helpers for reminders and meetings. Everything is India time
 * (Asia/Kolkata, UTC+05:30, no daylight saving).
 */
import { addDays, istDate, weekday } from "./dates.ts";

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

/** Next time a repeating reminder rings. Daily skips Sunday. */
export function nextRepeat(iso: string, repeat: "none" | "daily" | "weekly", now = new Date()) {
  if (repeat === "none") return null;
  const { date, time } = isoToIst(iso);
  let next = date;
  do {
    next = addDays(next, repeat === "weekly" ? 7 : 1);
    if (repeat === "daily" && weekday(next) === 0) next = addDays(next, 1);
  } while (istToIso(next, time) <= now.toISOString());
  return istToIso(next, time);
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
