import { AlarmClock, ChevronLeft, ChevronRight, MapPin, Repeat, Video } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import { AddTaskOnDay } from "@/components/planner/add-task-on-day";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import { PersonFilter } from "@/components/planner/person-filter";
import { PlannerButtons } from "@/components/planner/planner-buttons";
import { Stamp } from "@/components/stamp";
import { IST_TIME_ZONE, addDays, earliestNewTaskDate, istDate, weekday } from "@/lib/dates";
import { dueDateInPeriod } from "@/lib/routine";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";
import { isoToIst, istToIso } from "@/lib/when";
import { VIEWS, calendarDaysOf, daysFor, monthStart, type View } from "@/lib/calendar-views";
import { isWorkingDay } from "@/lib/workdays";
import { loadDirectory } from "@/server/directory";
import { loadMeetings } from "@/server/meetings";
import { loadProjectTasksOf } from "@/server/projects";
import { loadMyReminders } from "@/server/reminders";
import { loadRoutineItems } from "@/server/routine-queries";
import { loadDoneTasksBetween, loadVisibleTasks } from "@/server/task-queries";
import { loadWorkCalendar, loadWorkCalendarNotes } from "@/server/work-calendar";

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
      /** Shown on the day it was finished. */
      doneThatDay: boolean;
      /** Start → end, when the task spans several days. */
      span: { from: string; to: string } | null;
    }
  | {
      kind: "project";
      time: string;
      id: string;
      title: string;
      project: string;
      status: Parameters<typeof Stamp>[0]["status"];
      span: { from: string; to: string } | null;
    }
  | { kind: "reminder"; time: string; id: string; title: string }
  | { kind: "routine"; time: string; id: string; title: string };

/**
 * Calendar: Day · Week · Month — meetings, my tasks (open ones from their start date to
 * their end date, done ones on the day they were finished), my project tasks (start → end),
 * reminders and routine. Admins and the Super Admin can pick a person (?person=) to see
 * that person's tasks and project tasks; meetings, reminders and routine stay private.
 */
export default async function CalendarPage({ searchParams }: PageProps<"/tasks/calendar">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("planner");
  const tph = await getTranslations("pageHeader");
  const format = await getFormatter();
  const today = istDate();
  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "week";
  const isDate = (v: unknown): v is string =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const date = isDate(params.date) ? params.date : isDate(params.week) ? params.week : today;

  const canPickPerson = me.accessLevel === "FOUNDER" || me.accessLevel === "SUPER_ADMIN";
  const directory = canPickPerson ? await loadDirectory() : null;
  const picked =
    canPickPerson && typeof params.person === "string"
      ? directory?.people.find((p) => p.id === params.person && p.active)
      : undefined;
  const whoId = picked?.id ?? me.id;
  const own = whoId === me.id;

  const days = daysFor(view, date);
  const from = istToIso(days[0]!, "00:00");
  const to = istToIso(addDays(days[days.length - 1]!, 1), "00:00");

  const [meetings, openTasks, doneTasks, reminders, routine, workCalendar, dayNotes, projectTasks] =
    await Promise.all([
      own ? loadMeetings(from, to) : Promise.resolve([]),
      loadVisibleTasks(),
      // Older months too: loadVisibleTasks only has the last 3 weeks of finished tasks.
      loadDoneTasksBetween(whoId, from, to),
      own ? loadMyReminders() : Promise.resolve([]),
      own ? loadRoutineItems() : Promise.resolve([]),
      loadWorkCalendar(),
      loadWorkCalendarNotes(),
      loadProjectTasksOf(whoId),
    ]);

  const entries = new Map<string, Entry[]>(days.map((d) => [d, []]));
  const add = (day: string, e: Entry) => entries.get(day)?.push(e);
  for (const m of meetings) {
    const { date: day, time } = isoToIst(m.startsAt);
    add(day, {
      kind: "meeting",
      time,
      id: m.id,
      title: m.title,
      place: m.place,
      link: m.link,
      repeat: m.repeat !== "none",
    });
  }
  const tasks = new Map([...openTasks, ...doneTasks].map((task) => [task.id, task]));
  for (const task of tasks.values()) {
    if (task.ownerId !== whoId || task.status === "cancelled") continue;
    const doneThatDay = task.status === "done" && Boolean(task.doneAt);
    const onDays = calendarDaysOf(task);
    const span = onDays.length > 1 ? { from: onDays[0]!, to: onDays[onDays.length - 1]! } : null;
    for (const day of onDays) {
      add(day, {
        kind: "task",
        time: doneThatDay ? isoToIst(task.doneAt!).time : "",
        id: task.id,
        title: task.title,
        code: task.code,
        status: task.status,
        doneThatDay,
        span,
      });
    }
  }
  // Project tasks (not sub tasks — those are tasks above): every day from start to end.
  for (const pt of projectTasks) {
    const onDays = calendarDaysOf({
      status: pt.status,
      startDate: pt.startDate ?? pt.endDate,
      dueDate: pt.endDate ?? pt.startDate!,
      doneAt: null,
    });
    const span = onDays.length > 1 ? { from: onDays[0]!, to: onDays[onDays.length - 1]! } : null;
    for (const day of onDays) {
      add(day, {
        kind: "project",
        time: "",
        id: pt.id,
        title: pt.title,
        project: pt.project,
        status: pt.status,
        span,
      });
    }
  }
  for (const r of reminders) {
    if (r.employeeId !== me.id || r.dueAt < from || r.dueAt >= to) continue;
    const { date: day, time } = isoToIst(r.dueAt);
    add(day, { kind: "reminder", time, id: r.id, title: r.message });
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
  const sorted = (day: string) =>
    (entries.get(day) ?? []).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));

  const fmt = (d: string, options: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { ...options, timeZone: IST_TIME_ZONE });
  const href = (v: View, d: string) =>
    `/tasks/calendar?view=${v}&date=${d}${own ? "" : `&person=${whoId}`}`;

  // Arrows, title and "Today" for the chosen view.
  const step =
    view === "day"
      ? {
          prev: addDays(date, -1),
          next: addDays(date, 1),
          prevLabel: t("prevDay"),
          nextLabel: t("nextDay"),
        }
      : view === "week"
        ? {
            prev: addDays(date, -7),
            next: addDays(date, 7),
            prevLabel: t("prevWeek"),
            nextLabel: t("nextWeek"),
          }
        : {
            prev: monthStart(date, -1),
            next: monthStart(date, 1),
            prevLabel: t("prevMonth"),
            nextLabel: t("nextMonth"),
          };
  const title =
    view === "day"
      ? fmt(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : view === "week"
        ? `${fmt(days[0]!, { day: "numeric", month: "short" })} – ${fmt(days[6]!, { day: "numeric", month: "short", year: "numeric" })}`
        : fmt(monthStart(date), { month: "long", year: "numeric" });
  const showsToday =
    days.includes(today) && (view !== "month" || monthStart(date) === monthStart(today));
  const navLink =
    "inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-sunken";

  const offDay = (d: string) => !isWorkingDay(d, workCalendar);
  // "+ Task" on my own calendar, from 15 days back onwards.
  const earliest = earliestNewTaskDate();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="calendar"
        title={t("calendar")}
        subtitle={tph("calendar")}
        actions={<ListCalendarSwitch current="calendar" />}
      />

      {/* Day · Week · Month */}
      <nav
        aria-label={t("periodSwitch")}
        className="inline-flex self-start rounded-xl bg-sunken p-1"
      >
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={href(v, date)}
            aria-current={view === v ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold",
              view === v ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-text",
            )}
          >
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href={href(view, step.prev)} className={navLink} aria-label={step.prevLabel}>
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <Link href={href(view, step.next)} className={navLink} aria-label={step.nextLabel}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
          <span className="min-w-0 font-semibold">{title}</span>
          {!showsToday && (
            <Link
              href={href(view, today)}
              className="min-h-11 content-center px-2 font-semibold text-ink"
            >
              {t("goToday")}
            </Link>
          )}
        </div>
        {own && <PlannerButtons />}
      </div>

      {canPickPerson && directory && (
        <div className="flex flex-wrap items-center gap-3">
          <PersonFilter
            meId={me.id}
            value={whoId}
            people={[
              { id: me.id, name: me.name },
              ...directory.people
                .filter((p) => p.active && !p.isHidden && p.id !== me.id)
                .map((p) => ({ id: p.id, name: p.name }))
                .sort((a, b) => a.name.localeCompare(b.name)),
            ]}
          />
          {!own && <span className="text-sm text-muted">{t("othersCalendarNote")}</span>}
        </div>
      )}

      {view === "month" ? (
        <MonthGrid
          days={days}
          month={monthStart(date)}
          today={today}
          count={(d) => sorted(d).length}
          titles={(d) => sorted(d).map((e) => e.title)}
          offDay={offDay}
          weekdayLabel={(d) => fmt(d, { weekday: "short" })}
          dayLink={(d) => href("day", d)}
          labels={{
            more: (n) => t("moreCount", { count: n }),
            items: (n) => t("itemCount", { count: n }),
            today: t("todayLabel"),
          }}
        />
      ) : (
        <div className={cn("grid grid-cols-1 gap-3", view === "week" && "lg:grid-cols-2")}>
          {days.map((day) => {
            const list = sorted(day);
            const isToday = day === today;
            const note = dayNotes[day];
            return (
              <section
                key={day}
                className={cn(
                  "glass overflow-hidden rounded-2xl border",
                  isToday ? "border-2 border-ink" : "border-line",
                  view === "week" && offDay(day) && list.length === 0 && "opacity-60",
                )}
              >
                <h2 className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 font-semibold">
                  {view === "week" ? (
                    <Link href={href("day", day)} className="hover:underline">
                      {fmt(day, { weekday: "long", day: "numeric", month: "short" })}
                    </Link>
                  ) : (
                    <span>{t("itemCount", { count: list.length })}</span>
                  )}
                  <span className="flex items-center gap-1.5">
                    {offDay(day) && (
                      <span className="rounded-full bg-sunken px-2 text-xs font-semibold text-muted">
                        {note || t("dayOff")}
                      </span>
                    )}
                    {isToday && (
                      <span className="rounded-full bg-ink px-2 text-xs text-ink-foreground">
                        {t("todayLabel")}
                      </span>
                    )}
                    {own && day >= earliest && (
                      <AddTaskOnDay
                        day={day}
                        label={t("addTaskOn", {
                          day: fmt(day, { weekday: "long", day: "numeric", month: "long" }),
                        })}
                      />
                    )}
                  </span>
                </h2>
                {list.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted">{t("free")}</p>
                ) : (
                  <ol className="divide-y divide-line">
                    {list.map((e, i) => (
                      <EntryRow
                        key={`${e.kind}-${e.id}`}
                        entry={e}
                        number={i + 1}
                        t={t}
                        shortDay={(d) => fmt(d, { day: "numeric", month: "short" })}
                      />
                    ))}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** One line in the Day / Week list: number, time, what it is. */
function EntryRow({
  entry: e,
  number,
  t,
  shortDay,
}: {
  entry: Entry;
  number: number;
  t: Awaited<ReturnType<typeof getTranslations<"planner">>>;
  shortDay: (date: string) => string;
}) {
  return (
    <li className="flex min-h-12 items-center gap-3 px-4 py-2">
      <span className="w-5 shrink-0 text-right text-xs font-semibold text-muted tabular-nums">
        {number}.
      </span>
      <span className="w-11 shrink-0 text-sm font-semibold tabular-nums">{e.time}</span>
      {e.kind === "meeting" && (
        <>
          <Link href={`/meetings/${e.id}`} className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              {e.repeat && <Repeat className="mr-1 inline size-3.5" aria-label={t("repeats")} />}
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
      {e.kind === "project" && (
        <Link href="/tasks/projects" className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{e.title}</span>
            <span className="block text-xs text-muted">
              {e.span
                ? t("projectSpan", { from: shortDay(e.span.from), to: shortDay(e.span.to) })
                : t("projectTask")}{" "}
              · {e.project}
            </span>
          </span>
          <Stamp status={e.status} />
        </Link>
      )}
      {e.kind === "task" && (
        <Link href={`/tasks?task=${e.id}`} className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{e.title}</span>
            <span className="block text-xs text-muted">
              {e.doneThatDay
                ? t("taskDone")
                : e.span
                  ? t("taskSpan", { from: shortDay(e.span.from), to: shortDay(e.span.to) })
                  : t("taskDue")}{" "}
              · {e.code}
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
  );
}

/** Month: Mon–Sun grid; each day shows how much is on and opens the Day view. */
function MonthGrid({
  days,
  month,
  today,
  count,
  titles,
  offDay,
  weekdayLabel,
  dayLink,
  labels,
}: {
  days: string[];
  month: string;
  today: string;
  count: (d: string) => number;
  titles: (d: string) => string[];
  offDay: (d: string) => boolean;
  weekdayLabel: (d: string) => string;
  dayLink: (d: string) => string;
  labels: { more: (n: number) => string; items: (n: number) => string; today: string };
}) {
  const monthKey = month.slice(0, 7);
  return (
    <div className="glass overflow-hidden rounded-2xl border border-line">
      <div className="grid grid-cols-7 border-b border-line bg-sunken/60">
        {days.slice(0, 7).map((d) => (
          <span key={d} className="py-2 text-center text-xs font-semibold text-muted uppercase">
            {weekdayLabel(d)}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7">
        {days.map((d) => {
          const n = count(d);
          const inMonth = d.startsWith(monthKey);
          const list = titles(d);
          return (
            <li key={d} className="border-r border-b border-line [&:nth-child(7n)]:border-r-0">
              <Link
                href={dayLink(d)}
                aria-label={`${d} · ${labels.items(n)}`}
                className={cn(
                  "flex h-full min-h-16 flex-col gap-1 p-1 hover:bg-sunken sm:min-h-24 sm:p-1.5",
                  !inMonth && "opacity-40",
                  offDay(d) && "bg-sunken/50",
                )}
              >
                <span className="flex items-center justify-between">
                  <span
                    className={cn(
                      "inline-flex size-5 items-center justify-center rounded-full text-xs font-bold tabular-nums sm:size-6",
                      d === today && "bg-ink text-ink-foreground",
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {n > 0 && (
                    <span className="rounded-full bg-ink/10 px-1 text-[11px] font-bold text-ink tabular-nums sm:hidden">
                      {n}
                    </span>
                  )}
                </span>
                {/* Wider screens: the first items by name. */}
                <span className="hidden flex-col gap-0.5 sm:flex">
                  {list.slice(0, 3).map((title, i) => (
                    <span
                      key={i}
                      className="truncate rounded bg-ink/10 px-1 text-[11px] font-medium text-ink"
                    >
                      {title}
                    </span>
                  ))}
                  {list.length > 3 && (
                    <span className="text-[11px] font-semibold text-muted">
                      {labels.more(list.length - 3)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
