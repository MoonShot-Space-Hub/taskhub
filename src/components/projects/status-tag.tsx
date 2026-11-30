"use client";

import { CalendarDays, Check, ChevronDown, Repeat as RepeatIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setProjectRepeatAction, setProjectStatusAction } from "@/app/(app)/tasks/projects/actions";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { workingDaysInclusive } from "@/lib/projects";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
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
 * The status as a tag (words + colour). For people who may change the project it is a
 * button: tap it, then tap the new status — saved at once. Tasks and sub tasks also
 * get "Repeats" (daily / weekly / monthly): when a sub task is Done, the next one is
 * made automatically with the same length (owner, 2026-10-30).
 */
export function StatusTag({
  level,
  id,
  status,
  canEdit,
  repeat,
}: {
  level: "project" | "task" | "sub";
  id: string;
  status: ProjectStatus;
  canEdit: boolean;
  /** Tasks and sub tasks only. For a task: the repeat its open sub tasks share. */
  repeat?: Repeat;
}) {
  const ts = useTranslations("status");
  const t = useTranslations("projects");
  const tr = useTranslations("repeat");
  const [shownRepeat, setShownRepeat] = useState<Repeat | undefined>(repeat);
  const repeatNow = shownRepeat ?? repeat;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(status);
  const [pending, startTransition] = useTransition();
  const current = pending ? shown : status;
  const pill =
    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold";

  const repeatMark =
    repeatNow && repeatNow !== "none" ? (
      <span
        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-muted"
        title={tr(repeatNow)}
      >
        <RepeatIcon className="size-3.5" aria-hidden />
        {tr(repeatNow)}
      </span>
    ) : null;

  if (!canEdit) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className={cn(pill, STATUS_TONE[status])}>{ts(status)}</span>
        {repeatMark}
      </span>
    );
  }

  return (
    <span className="relative inline-flex items-center gap-1.5 self-start">
      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label={t("changeStatus", { status: ts(current) })}
            className={cn(pill, "min-h-8 px-2.5 pointer-coarse:min-h-11", STATUS_TONE[current])}
          >
            {ts(current)}
            <ChevronDown
              className={cn("size-3.5 transition-transform", open && "rotate-180")}
              aria-hidden
            />
          </button>
        </DropdownMenu.Trigger>
        {/* Rendered in a portal straight to <body> — the project card this sits inside
            is a "glass" surface (backdrop-filter + isolation), which on some browsers
            (seen on a Manager's phone) turns the card into the containing block for any
            fixed/absolute descendant instead of the viewport. That trapped the menu (and
            its old "tap outside to close" catcher) behind the project's own details,
            Milestones and task list painted right after it in the same card, so taps
            meant for a status option landed on whatever was underneath instead — "when i
            click on in progress im not able to update the status" (owner, 2026-11-30,
            from a screenshot showing the menu visibly jumbled with the Milestones
            section). Radix's portal + floating position sidesteps ancestor stacking
            entirely, the same way Sheet already escapes it for Dialog content. */}
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="z-50 flex w-44 flex-col gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-lg outline-none"
          >
            {STATUS_ORDER.filter(
              // Sub tasks are real tasks: once started they can't go back to "Not started".
              (s) => level !== "sub" || s !== "not_started" || current === "not_started",
            ).map((s) => (
              <DropdownMenu.Item
                key={s}
                disabled={pending}
                onSelect={() => {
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
                  "flex min-h-9 cursor-pointer items-center justify-between rounded-lg border px-2.5 text-left text-sm font-semibold outline-none data-[disabled]:opacity-50 pointer-coarse:min-h-11",
                  STATUS_TONE[s],
                  s === current && "ring-2 ring-ink/40",
                )}
              >
                {ts(s)}
                {s === current && <Check className="size-4" aria-hidden />}
              </DropdownMenu.Item>
            ))}
            {level !== "project" && (
              <>
                <DropdownMenu.Label className="mt-1 border-t border-line px-1 pt-1.5 text-[11px] font-bold tracking-wide text-muted uppercase">
                  {t("repeats")}
                </DropdownMenu.Label>
                {REPEATS.map((r) => (
                  <DropdownMenu.Item
                    key={r}
                    disabled={pending}
                    onSelect={() => {
                      if (r === repeatNow) return;
                      setShownRepeat(r);
                      startTransition(async () => {
                        const result = await setProjectRepeatAction(level, id, r);
                        if (!result.ok) {
                          setShownRepeat(repeat);
                          toast.error(t(`errors.${result.error ?? "generic"}`));
                        } else toast.success(t(level === "task" ? "repeatSetAll" : "repeatSet"));
                      });
                    }}
                    className={cn(
                      "flex min-h-9 cursor-pointer items-center justify-between rounded-lg px-2.5 text-left text-sm font-semibold outline-none hover:bg-sunken data-[disabled]:opacity-50 pointer-coarse:min-h-11",
                      r === repeatNow && "bg-ink/10 text-ink",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <RepeatIcon className="size-3.5" aria-hidden />
                      {tr(r)}
                    </span>
                    {r === repeatNow && <Check className="size-4" aria-hidden />}
                  </DropdownMenu.Item>
                ))}
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {repeatMark}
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
