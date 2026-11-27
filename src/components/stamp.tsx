"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const TASK_STATUSES = [
  "not_started",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const tone: Record<TaskStatus, string> = {
  not_started: "bg-sunken text-muted",
  in_progress: "bg-ink/10 text-ink",
  blocked: "bg-red/10 text-red",
  on_hold: "bg-haldi/10 text-haldi",
  done: "bg-green/10 text-green",
  cancelled: "bg-sunken text-muted line-through",
};

/**
 * The task status tag: a plain, flat label (no tilt, no stamp look — owner,
 * 2026-11-27: "make it look professional... not just something kind of stamp
 * on a normal paper... just keep the status tag"). Used ONLY for task status.
 * The word is always shown, so colour is never the only signal.
 */
export function Stamp({ status, className }: { status: TaskStatus; className?: string }) {
  const t = useTranslations("status");

  return (
    <span
      // Re-mounting on change replays the small entrance animation.
      key={status}
      role="status"
      className={cn(
        "inline-flex animate-tag-in items-center rounded-md px-2 py-0.5 text-xs font-bold tracking-wide whitespace-nowrap uppercase",
        tone[status],
        className,
      )}
    >
      {t(status)}
    </span>
  );
}
