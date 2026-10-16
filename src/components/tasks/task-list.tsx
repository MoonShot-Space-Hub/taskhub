"use client";

import { ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Stamp } from "@/components/stamp";
import { istDate } from "@/lib/dates";
import { isOverdue, type Group, type TaskRow } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";
import { useTaskSheet } from "./task-sheet-provider";

/** One task line: title, who / from whom, date and the status stamp. Tap opens it. */
export function TaskItem({ task, showOwner = true }: { task: TaskRow; showOwner?: boolean }) {
  const t = useTranslations("taskList");
  const format = useFormatter();
  const { openTask, names, meId } = useTaskSheet();
  const today = istDate();
  const late = isOverdue(task, today);
  const dueToday = task.dueDate === today && !late && task.status !== "done";
  const date = format.dateTime(new Date(`${task.dueDate}T00:00:00+05:30`), {
    day: "numeric",
    month: "short",
  });

  const who = task.ownerId === meId ? null : names.people[task.ownerId];
  const from = task.createdById !== task.ownerId ? names.people[task.createdById] : null;

  return (
    <button
      type="button"
      onClick={() => openTask(task.id)}
      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          {task.priority === "high" && (
            <span className="size-2.5 shrink-0 rounded-full bg-red" title={t("high")}>
              <span className="sr-only">{t("high")}</span>
            </span>
          )}
          <span className="truncate font-semibold">{task.title}</span>
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted">
          {task.code}
          {task.repeat !== "none" && (
            <span title={t("repeats")}>
              {" "}
              🔁<span className="sr-only">{t("repeats")}</span>
            </span>
          )}
          {task.stepsTotal > 0 && ` · ☑ ${task.stepsDone}/${task.stepsTotal}`}
          {showOwner && who && ` · ${who}`}
          {from && ` · ${t("from", { name: from })}`}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <Stamp status={task.status} />
        <span
          className={cn(
            "text-sm font-medium",
            late ? "text-red" : dueToday ? "text-haldi" : "text-muted",
          )}
        >
          {t("due", { date })}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </button>
  );
}

export function TaskGroups({ groups }: { groups: { group: Group; tasks: TaskRow[] }[] }) {
  const t = useTranslations("taskList");
  if (groups.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-6 text-center text-muted">
        {t("empty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ group, tasks }) => (
        <section key={group} className="overflow-hidden rounded-2xl border border-line bg-surface">
          <h2
            className={cn(
              "border-b border-line px-4 py-2.5 font-semibold",
              group === "overdue" && "text-red",
              group === "today" && "text-haldi",
            )}
          >
            {t(`groups.${group}`)} <span className="font-normal text-muted">({tasks.length})</span>
          </h2>
          <ul className="divide-y divide-line">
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
        floating && "fixed right-4 bottom-24 z-20 min-h-14 lg:right-10 lg:bottom-10",
      )}
    >
      <span className="text-2xl leading-none" aria-hidden>
        +
      </span>
      {label}
    </button>
  );
}
