import { AlarmClock, ChevronLeft, ChevronRight, MapPin, Repeat, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import { PlannerButtons } from "@/components/planner/planner-buttons";
import { Stamp } from "@/components/stamp";
import { IST_TIME_ZONE, addDays, istDate, startOfWeek, weekday } from "@/lib/dates";
import { dueDateInPeriod } from "@/lib/routine";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";
import { isoToIst, istToIso } from "@/lib/when";
import { loadMeetings } from "@/server/meetings";
import { loadMyReminders } from "@/server/reminders";
import { loadRoutineItems } from "@/server/routine-queries";
import { loadVisibleTasks } from "@/server/task-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("planner"))("calendar") };
}

type Entry =
  | {
      kind: "meeting";
      time: string;
      id: string;
      title: string;
      place: string;
      link: string;
      repeat: boolean;
    }
  | {
      kind: "task";
      time: string;
      id: string;
      title: string;
      code: string;
      status: Parameters<typeof Stamp>[0]["status"];
    }
  | { kind: "reminder"; time: string; id: string; title: string }
  | { kind: "routine"; time: string; id: string; title: string };

/** One week at a time: meetings, my tasks due, reminders and weekly / monthly routine. */
export default async function CalendarPage({ searchParams }: PageProps<"/tasks/calendar">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("planner");
  const format = await getFormatter();
  const today = istDate();
  const asked =
    typeof params.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.week)
      ? params.week
      : today;
  const monday = startOfWeek(asked);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const from = istToIso(monday, "00:00");
  const to = istToIso(addDays(monday, 7), "00:00");

  const [meetings, tasks, reminders, routine] = await Promise.all([
    loadMeetings(from, to),
    loadVisibleTasks(),
    loadMyReminders(),
    loadRoutineItems(),
  ]);

  const entries = new Map<string, Entry[]>(days.map((d) => [d, []]));
  const add = (day: string, e: Entry) => entries.get(day)?.push(e);
  for (const m of meetings) {
    const { date, time } = isoToIst(m.startsAt);
    add(date, {
      kind: "meeting",
      time,
      id: m.id,
      title: m.title,
      place: m.place,
      link: m.link,
      repeat: m.repeat !== "none",
    });
  }
  for (const task of tasks) {
    if (task.ownerId !== me.id || task.status === "cancelled") continue;
    add(task.dueDate, {
      kind: "task",
      time: "",
      id: task.id,
      title: task.title,
      code: task.code,
      status: task.status,
    });
  }
  for (const r of reminders) {
    if (r.employeeId !== me.id || r.dueAt < from || r.dueAt >= to) continue;
    const { date, time } = isoToIst(r.dueAt);
    add(date, { kind: "reminder", time, id: r.id, title: r.message });
  }
  for (const item of routine) {
    const mine =
      item.employeeId === me.id || (item.teamId !== null && me.teamIds.includes(item.teamId));
    if (!mine || item.frequency === "daily") continue;
    for (const day of days) {
      if (
        dueDateInPeriod(item, day) === day &&
        (item.frequency === "weekly" ? weekday(day) === item.dueWeekday : true)
      ) {
        add(day, { kind: "routine", time: "", id: `${item.id}-${day}`, title: item.title });
      }
    }
  }

  const dayLabel = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: IST_TIME_ZONE,
    });
  const range = `${format.dateTime(new Date(`${monday}T00:00:00+05:30`), { day: "numeric", month: "short" })} – ${format.dateTime(new Date(`${days[6]}T00:00:00+05:30`), { day: "numeric", month: "short", year: "numeric" })}`;
  const navLink =
    "inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-sunken";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{t("calendar")}</h1>
        <ListCalendarSwitch current="calendar" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={`/tasks/calendar?week=${addDays(monday, -7)}`}
            className={navLink}
            aria-label={t("prevWeek")}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <Link
            href={`/tasks/calendar?week=${addDays(monday, 7)}`}
            className={navLink}
            aria-label={t("nextWeek")}
          >
            <ChevronRight className="size-5" aria-hidden />
          </Link>
          <span className="font-semibold">{range}</span>
          {monday !== startOfWeek(today) && (
            <Link
              href="/tasks/calendar"
              className="min-h-11 content-center px-2 font-semibold text-ink"
            >
              {t("thisWeek")}
            </Link>
          )}
        </div>
        <PlannerButtons />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {days.map((day) => {
          const list = (entries.get(day) ?? []).sort((a, b) =>
            (a.time || "99").localeCompare(b.time || "99"),
          );
          const isToday = day === today;
          return (
            <section
              key={day}
              className={cn(
                "overflow-hidden rounded-2xl border bg-surface",
                isToday ? "border-2 border-ink" : "border-line",
                weekday(day) === 0 && list.length === 0 && "opacity-60",
              )}
            >
              <h2 className="flex items-center justify-between border-b border-line px-4 py-2 font-semibold">
                {dayLabel(day)}
                {isToday && (
                  <span className="rounded-full bg-ink px-2 text-xs text-ink-foreground">
                    {t("todayLabel")}
                  </span>
                )}
              </h2>
              {list.length === 0 ? (
                <p className="px-4 py-3 text-sm text-muted">{t("free")}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((e) => (
                    <li
                      key={`${e.kind}-${e.id}`}
                      className="flex min-h-12 items-center gap-3 px-4 py-2"
                    >
                      <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">
                        {e.time}
                      </span>
                      {e.kind === "meeting" && (
                        <>
                          <Link href={`/meetings/${e.id}`} className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">
                              {e.repeat && (
                                <Repeat
                                  className="mr-1 inline size-3.5"
                                  aria-label={t("repeats")}
                                />
                              )}
                              {e.title}
                            </span>
                            <span className="block text-xs text-muted">
                              {t("meeting")}
                              {e.place && (
                                <>
                                  {" · "}
                                  <MapPin className="inline size-3" aria-hidden /> {e.place}
                                </>
                              )}
                            </span>
                          </Link>
                          {e.link && (
                            <a
                              href={e.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-green px-3 text-sm font-semibold text-white"
                            >
                              <Video className="size-4" aria-hidden />
                              {t("join")}
                            </a>
                          )}
                        </>
                      )}
                      {e.kind === "task" && (
                        <Link
                          href={`/tasks?task=${e.id}`}
                          className="flex min-w-0 flex-1 items-center gap-2"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{e.title}</span>
                            <span className="block text-xs text-muted">
                              {t("taskDue")} · {e.code}
                            </span>
                          </span>
                          <Stamp status={e.status} />
                        </Link>
                      )}
                      {e.kind === "reminder" && (
                        <span className="min-w-0 flex-1 truncate">
                          <AlarmClock className="mr-1.5 inline size-4 text-haldi" aria-hidden />
                          <span className="sr-only">{t("reminder")}: </span>
                          {e.title}
                        </span>
                      )}
                      {e.kind === "routine" && (
                        <span className="min-w-0 flex-1 truncate">
                          <Repeat className="mr-1.5 inline size-4 text-green" aria-hidden />
                          <span className="sr-only">{t("routineItem")}: </span>
                          {e.title}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
