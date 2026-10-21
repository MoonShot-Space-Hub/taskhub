"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setProjectStatusAction } from "@/app/(app)/tasks/projects/actions";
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
  const te = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(status);
  const [pending, startTransition] = useTransition();
  const current = pending ? shown : status;
  const pill =
    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold";

  if (!canEdit) return <span className={cn(pill, STATUS_TONE[status])}>{ts(status)}</span>;

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("changeStatus", { status: ts(current) })}
        className={cn(pill, "min-h-7", STATUS_TONE[current])}
      >
        {ts(current)}
        <ChevronDown className="size-3" aria-hidden />
      </button>
      {open &&
        STATUS_ORDER.filter((s) => s !== current).map((s) => (
          <button
            key={s}
            type="button"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              setShown(s);
              startTransition(async () => {
                const result = await setProjectStatusAction(level, id, s);
                if (!result.ok) toast.error(te("generic"));
              });
            }}
            className={cn(pill, "min-h-7 opacity-80 hover:opacity-100", STATUS_TONE[s])}
          >
            {ts(s)}
          </button>
        ))}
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
  const nod = workingDaysInclusive(start, end);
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
