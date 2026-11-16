"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";

/**
 * "+ Task" on a calendar day: opens Add task with that date filled in. Shown on days up
 * to 15 days back too, so work people forgot to add can still go on the right day.
 */
export function AddTaskOnDay({ day, label }: { day: string; label: string }) {
  const t = useTranslations("planner");
  const { openNewTask } = useTaskSheet();
  return (
    <button
      type="button"
      onClick={() => openNewTask({ dueDate: day })}
      aria-label={label}
      title={label}
      className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ink hover:bg-sunken"
    >
      <Plus className="size-4" aria-hidden />
      {t("addTaskShort")}
    </button>
  );
}
