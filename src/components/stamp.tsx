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
  not_started: "text-muted",
  in_progress: "text-ink",
  blocked: "text-red",
  on_hold: "text-haldi",
  done: "text-green",
  cancelled: "text-muted line-through",
};

/**
 * The signature rubber-stamp task status: double border, tilted -5°, and it
 * "stamps" again whenever the status changes. Used ONLY for task status.
 * The word is always shown, so colour is never the only signal.
 */
export function Stamp({ status, className }: { status: TaskStatus; className?: string }) {
  const t = useTranslations("status");

  return (
    <span
      // Re-mounting on change replays the stamp animation.
      key={status}
      role="status"
      className={cn(
        "inline-block -rotate-[5deg] animate-stamp rounded-md border-[3px] border-double border-current px-2 py-0.5 text-xs font-extrabold tracking-wider whitespace-nowrap uppercase",
        tone[status],
        className,
      )}
    >
      {t(status)}
    </span>
  );
}
