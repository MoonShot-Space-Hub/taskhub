"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { STATUS_TONE } from "@/components/projects/status-tag";
import { CenterPopup } from "@/components/ui/center-popup";
import { seedColorIndex } from "@/lib/color-seed";
import { cn } from "@/lib/utils";
import type { ProjectSummary } from "./parts";

/**
 * The Manager's "All teams" team name, tapped instead of followed as a link —
 * opens a small, centred popup naming the team's HOD and every one of its own
 * projects (every status, not just Done), the same pop-up pattern as the
 * Total/To do/In progress/Done/Overdue numbers (owner, 2026-12-14: "after
 * clicking on AI automation team... it shows like AI automation team, Manish
 * is the HOD and their complete team... all the projects").
 */
export function TeamProjectsCell({
  teamId,
  teamName,
  hodLabel,
  hod,
  noHodLabel,
  noProjectsLabel,
  projects,
}: {
  teamId: string;
  teamName: string;
  hodLabel: string;
  hod: string;
  noHodLabel: string;
  noProjectsLabel: string;
  projects: ProjectSummary[];
}) {
  const ts = useTranslations("status");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 font-semibold text-ink underline-offset-2 hover:underline"
      >
        <span
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: `var(--chat-sender-${seedColorIndex(teamId)})` }}
          aria-hidden
        />
        {teamName}
      </button>
      <CenterPopup open={open} onOpenChange={setOpen} title={teamName}>
        <p className="mb-3 text-sm text-muted">{hod ? `${hodLabel}: ${hod}` : noHodLabel}</p>
        {projects.length ? (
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
        ) : (
          <p className="text-sm text-muted">{noProjectsLabel}</p>
        )}
      </CenterPopup>
    </>
  );
}
