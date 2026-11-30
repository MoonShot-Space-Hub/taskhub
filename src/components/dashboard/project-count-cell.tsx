"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { STATUS_TONE } from "@/components/projects/status-tag";
import { CenterPopup } from "@/components/ui/center-popup";
import { cn } from "@/lib/utils";
import type { ProjectSummary } from "./parts";

/**
 * A number in the Manager's "All teams" Total / To do / In progress / Done /
 * Overdue columns. Tapping it opens a small, centred list naming the matching
 * projects — same idea and look as a task count cell (`TaskCountCell`), just
 * for projects: a name and its status tag, nothing to tap through to (owner,
 * 2026-11-30: "what all things are there, but not in the detail way, the way
 * it is inside, the same way... I want the pop-up in the center"). Nothing to
 * tap when the count is 0.
 */
export function ProjectCountCell({
  count,
  projects,
  label,
  teamName,
  tone,
  bold,
  className = "px-2",
}: {
  count: number;
  projects: ProjectSummary[];
  label: string;
  teamName: string;
  tone?: "red";
  bold?: boolean;
  className?: string;
}) {
  const ts = useTranslations("status");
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
          bold && "font-semibold",
          className,
          tone === "red" && "font-bold text-red",
        )}
      >
        {count}
      </button>
      <CenterPopup open={open} onOpenChange={setOpen} title={`${teamName} · ${label}`}>
        <ul className="flex flex-col gap-2">
          {projects.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3"
            >
              <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                {p.name}
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
                  STATUS_TONE[p.status],
                )}
              >
                {ts(p.status)}
              </span>
            </li>
          ))}
        </ul>
      </CenterPopup>
    </>
  );
}
