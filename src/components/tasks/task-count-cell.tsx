"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Sheet } from "@/components/ui/sheet";
import type { TaskRow } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";
import { useTaskSheet } from "./task-sheet-provider";

/**
 * A number in the Manager's department breakdown (To do / In progress / Done
 * today / Overdue). Tapping it opens a small list of the matching tasks, so the
 * Manager can see what's actually in that count without leaving the page
 * (owner, 2026-11-27: "so manager can see what is there in to do or what is
 * there in due"). Nothing to tap when the count is 0.
 */
export function TaskCountCell({
  count,
  tasks,
  label,
  personName,
  tone,
  className = "px-2",
}: {
  count: number;
  tasks: TaskRow[];
  label: string;
  personName: string;
  tone?: "red";
  className?: string;
}) {
  const t = useTranslations("taskList");
  const { openTask } = useTaskSheet();
  const [open, setOpen] = useState(false);

  if (count === 0) {
    return (
      <span className={cn("block py-2.5 text-right text-muted tabular-nums", className)}>0</span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "block w-full py-2.5 text-right tabular-nums underline-offset-2 hover:underline",
          className,
          tone === "red" && "font-bold text-red",
        )}
      >
        {count}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={`${personName} · ${label}`}>
        <ul className="flex flex-col gap-2">
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  openTask(task.id);
                }}
                className="flex w-full flex-col gap-0.5 rounded-xl border border-line bg-surface p-3 text-left hover:bg-sunken"
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <span className="rounded-md bg-sunken px-1.5 py-0.5 tabular-nums">
                    {task.code}
                  </span>
                </span>
                <span className="font-semibold [overflow-wrap:anywhere]">{task.title}</span>
                <span className="text-sm text-muted">{t("due", { date: task.dueDate })}</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
