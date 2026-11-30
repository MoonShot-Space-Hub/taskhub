"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CenterPopup } from "@/components/ui/center-popup";
import type { TaskRow } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";

/**
 * A number in the Manager's department breakdown (To do / In progress / Done
 * today / Overdue). Tapping it opens a small list naming the matching tasks, so
 * the Manager can see what's pending without leaving the page (owner,
 * 2026-11-27: "so manager can see what is there in to do or what is there in
 * due"). The list stops there on purpose — a task's own name, code and due
 * date, nothing to tap through to (owner, 2026-11-27: "this much of detail
 * they can only see what is pending not each one in detail") — the Manager
 * doesn't get the full task panel (owner/given-by, status, actions, files)
 * from here. Nothing to tap when the count is 0. Centred pop-up, not a bottom
 * sheet (owner, 2026-11-30: "I want the pop-up in the center").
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
      <CenterPopup open={open} onOpenChange={setOpen} title={`${personName} · ${label}`}>
        <ul className="flex flex-col gap-2">
          {tasks.map((task) => (
            <li
              key={task.id}
              className="flex flex-col gap-0.5 rounded-xl border border-line bg-surface p-3"
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                <span className="rounded-md bg-sunken px-1.5 py-0.5 tabular-nums">{task.code}</span>
              </span>
              <span className="font-semibold [overflow-wrap:anywhere]">{task.title}</span>
              <span className="text-sm text-muted">{t("due", { date: task.dueDate })}</span>
            </li>
          ))}
        </ul>
      </CenterPopup>
    </>
  );
}
