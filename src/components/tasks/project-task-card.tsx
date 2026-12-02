"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Stamp } from "@/components/stamp";
import { istDate } from "@/lib/dates";
import { isOpen } from "@/lib/tasks/model";
import type { BoardProjectTask } from "@/lib/tasks/views";
import { cn } from "@/lib/utils";

/**
 * A project's own main task, shown on the Board next to regular tasks (Employee/HOD —
 * owner, 2026-12-02). Not draggable: its status already has a proper editor on the
 * Projects tab (`StatusTag`, fixed in Version 2.84) — this card just tracks it and
 * links there instead of reimplementing status changes here.
 */
export function ProjectTaskCard({ task }: { task: BoardProjectTask }) {
  const t = useTranslations("taskList");
  const format = useFormatter();
  const today = istDate();
  const late = isOpen(task) && !!task.dueDate && task.dueDate < today;
  const done = task.status === "done";
  const dueToday = task.dueDate === today && !late && !done;
  const date = task.dueDate
    ? format.dateTime(new Date(`${task.dueDate}T00:00:00+05:30`), {
        day: "numeric",
        month: "short",
      })
    : null;

  return (
    <Link
      href={`/tasks/projects?project=${task.projectId}`}
      className={cn(
        "glass flex h-full w-full flex-col gap-3 rounded-2xl border border-l-4 border-line p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-ink",
        late
          ? "border-l-red"
          : dueToday
            ? "border-l-haldi"
            : done
              ? "border-l-green"
              : "border-l-line",
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="rounded-md bg-ink/10 px-1.5 py-0.5 text-xs font-semibold text-ink">
          {t("projectTag", { name: task.project })}
        </span>
        <Stamp status={task.status} />
      </span>

      <span className="line-clamp-2 text-base leading-snug font-semibold [overflow-wrap:anywhere]">
        {task.title}
      </span>

      {date && (
        <span
          className={cn(
            "mt-auto flex items-center gap-1.5 border-t border-line pt-3 text-sm font-semibold",
            late ? "text-red" : dueToday ? "text-haldi" : "text-muted",
          )}
        >
          <CalendarDays className="size-4" aria-hidden />
          {late ? t("lateSince", { date }) : dueToday ? t("dueToday") : t("due", { date })}
        </span>
      )}
    </Link>
  );
}
