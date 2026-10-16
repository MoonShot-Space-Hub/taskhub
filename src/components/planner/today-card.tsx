import { AlarmClock, MapPin, Video } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { IST_TIME_ZONE } from "@/lib/dates";
import type { Meeting } from "@/server/meetings";
import type { ReminderRow } from "@/server/reminders";
import { PlannerButtons } from "./planner-buttons";

/** Home: today's meetings (with Join) and reminders, plus "+ Reminder" / "+ Meeting". */
export async function TodayCard({
  meetings,
  reminders,
  meId,
}: {
  meetings: Meeting[];
  reminders: ReminderRow[];
  meId: string;
}) {
  const t = await getTranslations("planner");
  const format = await getFormatter();
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone: IST_TIME_ZONE });
  const mine = reminders.filter((r) => r.employeeId === meId);
  const empty = meetings.length === 0 && mine.length === 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="font-semibold">{t("today")}</h2>
        <Link
          href="/tasks/calendar"
          className="min-h-11 content-center text-sm font-semibold text-ink"
        >
          {t("openCalendar")}
        </Link>
      </header>
      {empty && <p className="px-4 pt-3 text-muted">{t("nothingToday")}</p>}
      <ul className="divide-y divide-line">
        {meetings.map((m) => {
          const response = m.attendees.find((a) => a.employeeId === meId)?.response;
          return (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-16 shrink-0 font-semibold tabular-nums">{time(m.startsAt)}</span>
              <Link href={`/meetings/${m.id}`} className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{m.title}</span>
                <span className="block truncate text-sm text-muted">
                  {m.place && (
                    <>
                      <MapPin className="mr-1 inline size-3.5" aria-hidden />
                      {m.place} ·{" "}
                    </>
                  )}
                  {response === "pending" ? t("notAnswered") : t(`response.${response ?? "yes"}`)}
                </span>
              </Link>
              {m.link && (
                <a
                  href={m.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-green px-3 font-semibold text-white"
                >
                  <Video className="size-4" aria-hidden />
                  {t("join")}
                </a>
              )}
            </li>
          );
        })}
        {mine.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-16 shrink-0 font-semibold tabular-nums">{time(r.dueAt)}</span>
            <span className="min-w-0 flex-1 truncate">
              <AlarmClock className="mr-1.5 inline size-4 text-haldi" aria-hidden />
              <span className="sr-only">{t("reminder")}: </span>
              {r.message}
            </span>
          </li>
        ))}
      </ul>
      <div className="px-4 py-3">
        <PlannerButtons />
      </div>
    </section>
  );
}
