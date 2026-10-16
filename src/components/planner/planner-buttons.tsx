"use client";

import { BellPlus, CalendarPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";

/** "+ Reminder" and "+ Meeting" (Home and Calendar). */
export function PlannerButtons() {
  const t = useTranslations("planner");
  const { openReminder, openMeeting } = useTaskSheet();
  const style =
    "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken";
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={style} onClick={() => openReminder()}>
        <BellPlus className="size-4" aria-hidden />
        {t("addReminder")}
      </button>
      <button type="button" className={style} onClick={() => openMeeting()}>
        <CalendarPlus className="size-4" aria-hidden />
        {t("newMeeting")}
      </button>
    </div>
  );
}
