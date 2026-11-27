"use client";

import { CalendarDays, ListChecks, Repeat } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Stamp } from "@/components/stamp";
import { istDate } from "@/lib/dates";
import { isOverdue, type Group, type TaskRow } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";
import { LabelChip } from "./label-chip";
import { useTaskLabels } from "./labels-context";
import { useTaskSheet } from "./task-sheet-provider";

/** First letters of a name, for the small round avatar. */
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/**
 * One task as a card: code, priority and status stamp on top, the title, then the due
 * date and who it is for (always, also on my own tasks). A coloured left edge helps (red late, amber today, green done),
 * but the words always say it too. Tap opens it.
 */
export function TaskItem({ task, showOwner = true }: { task: TaskRow; showOwner?: boolean }) {
  const t = useTranslations("taskList");
  const format = useFormatter();
  const { openTask, names } = useTaskSheet();
  const today = istDate();
  const late = isOverdue(task, today);
  const done = task.status === "done";
  const dueToday = task.dueDate === today && !late && !done;
  const date = format.dateTime(new Date(`${task.dueDate}T00:00:00+05:30`), {
    day: "numeric",
    month: "short",
  });

  // Owner (2026-11-23): the title says the work; who does it always shows at the bottom.
  const who = names.people[task.ownerId];
  const from = task.createdById !== task.ownerId ? names.people[task.createdById] : null;
  const labels = useTaskLabels(task.labelIds);

  return (
    <button
      type="button"
      onClick={() => openTask(task.id)}
      className={cn(
        "flex h-full w-full flex-col gap-3 rounded-2xl border border-l-4 border-line bg-surface p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-ink",
        late
          ? "border-l-red"
          : dueToday
            ? "border-l-haldi"
            : done
              ? "border-l-green"
              : "border-l-line",
      )}
    >
      <span className="flex items-start gap-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
          <span className="rounded-md bg-sunken px-1.5 py-0.5 tabular-nums">{task.code}</span>
          {task.priority === "high" && (
            <span className="rounded-md bg-red/10 px-1.5 py-0.5 text-red">{t("high")}</span>
          )}
          {task.kind === "record" && (
            <span className="rounded-md bg-ink/10 px-1.5 py-0.5 text-ink">{t("record")}</span>
          )}
          {task.needsName && (
            <span className="rounded-md bg-haldi/10 px-1.5 py-0.5 text-haldi">{t("addName")}</span>
          )}
          {task.repeat !== "none" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-sunken px-1.5 py-0.5">
              <Repeat className="size-3" aria-hidden /> {t("repeats")}
            </span>
          )}
        </span>
        {/* A little room so the tilted stamp stays inside the card. */}
        <span className="shrink-0 pt-1 pr-1">
          <Stamp status={task.status} />
        </span>
      </span>

      <span className="line-clamp-2 text-base leading-snug font-semibold [overflow-wrap:anywhere]">
        {task.title}
      </span>

      {labels.length > 0 && (
        <span className="-mt-1 flex flex-wrap gap-1">
          {labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
        </span>
      )}

      <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-3 text-sm">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 font-semibold",
            late ? "text-red" : dueToday ? "text-haldi" : "text-muted",
          )}
        >
          <CalendarDays className="size-4" aria-hidden />
          {late ? t("lateSince", { date }) : dueToday ? t("dueToday") : t("due", { date })}
        </span>
        {task.stepsTotal > 0 && (
          <span className="inline-flex items-center gap-1 text-muted">
            <ListChecks className="size-4" aria-hidden />
            {task.stepsDone}/{task.stepsTotal}
          </span>
        )}
        {showOwner && who && (
          <span className="ml-auto inline-flex min-w-0 items-center gap-1.5 text-muted">
            <span
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[10px] font-bold text-ink"
              aria-hidden
            >
              {initials(who)}
            </span>
            <span className="truncate">{who}</span>
          </span>
        )}
      </span>
      {from && <span className="-mt-1.5 text-xs text-muted">{t("from", { name: from })}</span>}
    </button>
  );
}

/** Groups (Overdue, Due today, …), each a heading with its cards in a grid. */
export function TaskGroups({ groups }: { groups: { group: Group; tasks: TaskRow[] }[] }) {
  const t = useTranslations("taskList");
  if (groups.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
        {t("empty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {groups.map(({ group, tasks }) => (
        <section key={group} aria-labelledby={`group-${group}`}>
          <h2
            id={`group-${group}`}
            className={cn(
              "mb-3 flex items-center gap-2 text-sm font-bold tracking-wide uppercase",
              group === "overdue" ? "text-red" : group === "today" ? "text-haldi" : "text-muted",
            )}
          >
            {t(`groups.${group}`)}
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted tabular-nums">
              {tasks.length}
            </span>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {tasks.map((task) => (
              <li key={task.id}>
                <TaskItem task={task} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function AddTaskButton({
  label,
  ownerId,
  floating = false,
}: {
  label: string;
  ownerId?: string;
  floating?: boolean;
}) {
  const { openNewTask } = useTaskSheet();
  return (
    <button
      type="button"
      onClick={() => openNewTask(ownerId)}
      className={cn(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-ink-foreground shadow-lg hover:opacity-90",
        floating &&
          "fixed right-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 min-h-14 lg:right-10 lg:bottom-10",
      )}
    >
      <span className="text-2xl leading-none" aria-hidden>
        +
      </span>
      {label}
    </button>
  );
}
