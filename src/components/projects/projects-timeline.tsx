"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { addDays, weekday } from "@/lib/dates";
import { barOf, daysBetween, timelineRange, type Span } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import type { Project, ProjectStatus } from "@/server/projects";

/** Width of one day on the Timeline (px). */
const DAY = 28;

const BAR: Record<ProjectStatus, string> = {
  not_started: "bg-gray-400",
  in_progress: "bg-ink",
  blocked: "bg-red",
  on_hold: "bg-haldi",
  done: "bg-green/60",
  cancelled: "bg-gray-300",
};

type Row = {
  key: string;
  level: "project" | "task" | "sub";
  label: string;
  sub?: string;
  status: ProjectStatus;
  span: Span;
  /** Sub tasks are real tasks: tapping the bar opens it. */
  taskId?: string;
  milestones?: Project["milestones"];
};

/** The span of a project or task: its own dates, else the dates of what is inside it. */
function spanFrom(own: Span, inner: Span[]): Span {
  const starts = inner.map((s) => s.start ?? s.end).filter((d): d is string => Boolean(d));
  const ends = inner.map((s) => s.end ?? s.start).filter((d): d is string => Boolean(d));
  return {
    start: own.start ?? (starts.length ? starts.sort()[0]! : null),
    end: own.end ?? (ends.length ? ends.sort()[ends.length - 1]! : null),
  };
}

/**
 * Timeline (Gantt): every project, its tasks and sub tasks as bars from start date to end
 * date; ◆ marks milestones; the green line is today. Scrolls sideways; names stay put.
 */
export function ProjectsTimeline({
  projects,
  names,
  today,
}: {
  projects: Project[];
  names: Record<string, string>;
  today: string;
}) {
  const t = useTranslations("projects");
  const ts = useTranslations("status");
  const format = useFormatter();
  const { openTask } = useTaskSheet();

  const rows: Row[] = projects.flatMap((p) => {
    const taskRows = p.tasks.flatMap((task): Row[] => {
      const subs = task.subTasks.map((s): Row => ({
        key: `s-${s.id}`,
        level: "sub",
        label: s.title,
        sub: names[s.ownerId],
        status: s.status,
        span: { start: s.startDate, end: s.endDate },
        taskId: s.id,
      }));
      return [
        {
          key: `t-${task.id}`,
          level: "task",
          label: task.title,
          status: task.status,
          span: spanFrom(
            { start: task.startDate, end: task.endDate },
            subs.map((s) => s.span),
          ),
        },
        ...subs,
      ];
    });
    return [
      {
        key: `p-${p.id}`,
        level: "project",
        label: p.name,
        status: p.status,
        span: spanFrom({ start: p.startDate, end: p.endDate }, [
          ...taskRows.map((r) => r.span),
          ...p.milestones.map((m) => ({ start: m.dueDate, end: m.dueDate })),
        ]),
        milestones: p.milestones,
      },
      ...taskRows,
    ];
  });

  const range = timelineRange(
    rows.map((r) => r.span),
    today,
  );
  const days = Array.from({ length: daysBetween(range.from, range.to) + 1 }, (_, i) =>
    addDays(range.from, i),
  );
  const width = days.length * DAY;
  const todayAt = daysBetween(range.from, today);
  const short = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });

  if (rows.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
        {t("empty")}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <div style={{ width: `calc(14rem + ${width}px)` }} className="relative">
        {/* Month and day header. */}
        <div className="sticky top-0 z-10 flex border-b border-line bg-surface">
          <div className="sticky left-0 z-20 w-36 shrink-0 border-r border-line bg-surface px-3 py-2 text-xs font-bold tracking-wide text-muted uppercase sm:w-56">
            {t("timelineName")}
          </div>
          <div className="relative" style={{ width }}>
            <div className="flex h-5">
              {days.map((d, i) =>
                i === 0 || d.endsWith("-01") ? (
                  <span
                    key={d}
                    className="absolute top-0.5 pl-1 text-xs font-bold whitespace-nowrap text-text"
                    style={{ left: i * DAY }}
                  >
                    {format.dateTime(new Date(`${d}T00:00:00+05:30`), {
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                ) : null,
              )}
            </div>
            <div className="flex">
              {days.map((d) => (
                <span
                  key={d}
                  style={{ width: DAY }}
                  className={cn(
                    "shrink-0 py-1 text-center text-[11px] tabular-nums",
                    d === today ? "font-bold text-ink" : "text-muted",
                    weekday(d) >= 6 && "bg-sunken",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Rows. */}
        <ul>
          {rows.map((row) => {
            const bar = barOf(row.span, range);
            const dates =
              row.span.start || row.span.end
                ? `${short(row.span.start ?? row.span.end!)} → ${short(row.span.end ?? row.span.start!)}`
                : t("noDates");
            const label = `${row.label} · ${ts(row.status)} · ${dates}`;
            return (
              <li key={row.key} className="flex border-b border-line last:border-b-0">
                <div
                  className={cn(
                    "sticky left-0 z-10 flex w-36 shrink-0 flex-col justify-center border-r border-line bg-surface py-1.5 pr-2 sm:w-56",
                    row.level === "project" ? "pl-3" : row.level === "task" ? "pl-6" : "pl-9",
                  )}
                >
                  <span
                    className={cn(
                      "truncate text-sm",
                      row.level === "project"
                        ? "font-bold"
                        : row.level === "task"
                          ? "font-semibold"
                          : "",
                    )}
                    title={row.label}
                  >
                    {row.label}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {ts(row.status)}
                    {row.sub ? ` · ${row.sub}` : ""}
                  </span>
                </div>
                <div className="relative min-h-12" style={{ width }}>
                  {/* Weekends shaded, today marked. */}
                  {days.map((d, i) =>
                    weekday(d) >= 6 ? (
                      <span
                        key={d}
                        className="absolute inset-y-0 bg-sunken/70"
                        style={{ left: i * DAY, width: DAY }}
                        aria-hidden
                      />
                    ) : null,
                  )}
                  <span
                    className="absolute inset-y-0 w-0.5 bg-[var(--focus)]"
                    style={{ left: todayAt * DAY + DAY / 2 }}
                    aria-hidden
                  />
                  {bar &&
                    (row.taskId ? (
                      <button
                        type="button"
                        onClick={() => openTask(row.taskId!)}
                        aria-label={label}
                        title={label}
                        className={cn(
                          "absolute top-1/2 h-6 -translate-y-1/2 rounded-md hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ink",
                          BAR[row.status],
                        )}
                        style={{ left: bar.offset * DAY + 2, width: bar.length * DAY - 4 }}
                      />
                    ) : (
                      <span
                        role="img"
                        aria-label={label}
                        title={label}
                        className={cn(
                          "absolute top-1/2 -translate-y-1/2 rounded-md",
                          row.level === "project" ? "h-3 opacity-60" : "h-4 opacity-80",
                          BAR[row.status],
                        )}
                        style={{ left: bar.offset * DAY + 2, width: bar.length * DAY - 4 }}
                      />
                    ))}
                  {row.milestones?.map((m) => {
                    const at = barOf({ start: m.dueDate, end: m.dueDate }, range);
                    if (!at) return null;
                    const text = `${t("milestone")}: ${m.title} · ${short(m.dueDate)}${m.done ? ` · ${t("milestoneReached")}` : ""}`;
                    return (
                      <span
                        key={m.id}
                        role="img"
                        aria-label={text}
                        title={text}
                        className={cn(
                          "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-surface",
                          m.done ? "bg-green" : "bg-haldi",
                        )}
                        style={{ left: at.offset * DAY + DAY / 2 }}
                      />
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="border-t border-line px-3 py-2 text-xs text-muted">{t("timelineHint")}</p>
    </div>
  );
}
