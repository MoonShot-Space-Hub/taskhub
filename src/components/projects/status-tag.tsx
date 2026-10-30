"use client";

import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setProjectStatusAction } from "@/app/(app)/tasks/projects/actions";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { workingDaysInclusive } from "@/lib/projects";
import { cn } from "@/lib/utils";
import type { ProjectStatus } from "@/server/projects";

export const STATUS_ORDER: ProjectStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
  "cancelled",
];

export const STATUS_TONE: Record<ProjectStatus, string> = {
  not_started: "border-line bg-sunken text-text",
  in_progress: "border-ink/40 bg-ink/10 text-ink",
  blocked: "border-red/50 bg-red/10 text-red",
  on_hold: "border-haldi/50 bg-haldi/10 text-haldi",
  done: "border-green/50 bg-green/10 text-green",
  cancelled: "border-line bg-sunken text-muted line-through",
};

/**
 * The status as a tag (words + colour). For the AI Automation team it is a button:
 * tap it, then tap the new status — saved at once.
 */
export function StatusTag({
  level,
  id,
  status,
  canEdit,
}: {
  level: "project" | "task" | "sub";
  id: string;
  status: ProjectStatus;
  canEdit: boolean;
}) {
  const ts = useTranslations("status");
  const t = useTranslations("projects");
  const [open, setOpen] = useState(false);
  // Open upwards when there is no room below (bottom of the screen).
  const [up, setUp] = useState(false);
  const [shown, setShown] = useState(status);
  const [pending, startTransition] = useTransition();
  const current = pending ? shown : status;
  const pill =
    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold";

  if (!canEdit) return <span className={cn(pill, STATUS_TONE[status])}>{ts(status)}</span>;

  return (
    <span className="relative inline-flex self-start">
      <button
        type="button"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setUp(window.innerHeight - box.bottom < 300 && box.top > 300);
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t("changeStatus", { status: ts(current) })}
        className={cn(pill, "min-h-8 px-2.5 pointer-coarse:min-h-11", STATUS_TONE[current])}
      >
        {ts(current)}
        <ChevronDown
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open && (
        <>
          {/* Tap anywhere else to close. */}
          <button
            type="button"
            className="fixed inset-0 z-20 cursor-default"
            aria-label={t("cancel")}
            onClick={() => setOpen(false)}
          />
          <span
            role="listbox"
            className={cn(
              "absolute left-0 z-30 flex w-44 flex-col gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-lg",
              up ? "bottom-full mb-1" : "top-full mt-1",
            )}
          >
            {STATUS_ORDER.filter(
              // Sub tasks are real tasks: once started they can't go back to "Not started".
              (s) => level !== "sub" || s !== "not_started" || current === "not_started",
            ).map((s) => (
              <button
                key={s}
                type="button"
                role="option"
                aria-selected={s === current}
                disabled={pending}
                onClick={() => {
                  setOpen(false);
                  if (s === current) return;
                  // Same rule as Tasks: "Blocked" needs the reason.
                  const blocker =
                    s === "blocked" && level === "sub" ? window.prompt(t("whatBlocks")) : "";
                  if (blocker === null) return;
                  setShown(s);
                  startTransition(async () => {
                    const result = await setProjectStatusAction(level, id, s, blocker);
                    if (!result.ok) toast.error(t(`errors.${result.error ?? "generic"}`));
                  });
                }}
                className={cn(
                  "flex min-h-9 items-center justify-between rounded-lg border px-2.5 text-left text-sm font-semibold pointer-coarse:min-h-11",
                  STATUS_TONE[s],
                  s === current && "ring-2 ring-ink/40",
                )}
              >
                {ts(s)}
                {s === current && <Check className="size-4" aria-hidden />}
              </button>
            ))}
          </span>
        </>
      )}
    </span>
  );
}

/** "21 Oct → 27 Oct · 6 days · added 20 Oct" (+ "Late" when the end date has passed). */
export function DatesLine({
  start,
  end,
  createdAt,
  finished,
  today,
  className,
}: {
  start: string | null;
  end: string | null;
  createdAt: string;
  finished: boolean;
  today: string;
  className?: string;
}) {
  const t = useTranslations("projects");
  const format = useFormatter();
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });
  const calendar = useWorkCalendar();
  const nod = workingDaysInclusive(start, end, calendar);
  const late = !finished && Boolean(end) && end! < today;
  return (
    <span
      className={cn(
        "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted",
        className,
      )}
    >
      <CalendarDays className="size-3.5 shrink-0" aria-hidden />
      <span>
        {start ? day(start) : t("noStart")} → {end ? day(end) : t("noEnd")}
      </span>
      {nod !== null && <span>· {t("nod", { count: nod })}</span>}
      <span>
        ·{" "}
        {t("addedOn", {
          date: format.dateTime(new Date(createdAt), { day: "numeric", month: "short" }),
        })}
      </span>
      {late && <span className="font-bold text-red">· {t("late")}</span>}
    </span>
  );
}
