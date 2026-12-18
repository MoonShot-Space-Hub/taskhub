"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import type { StatsCardData } from "@/server/message-queries";

/** "2026-12-09" → "09 December 2026" — a human-readable date on the chat card and in
 * "Copy as text", never the raw ISO string the form itself stores. */
export function formatStatsDate(iso: string, format: ReturnType<typeof useFormatter>): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return format.dateTime(new Date(y, m - 1, d), { day: "2-digit", month: "long", year: "numeric" });
}

/** A card posted before `primary` existed has it on no field at all — read that as
 * "show everything collapsed, nothing more to expand" (its own historical record,
 * never retroactively reshaped). A new card always tags every field explicitly. */
function splitFields(stats: StatsCardData) {
  const hasTags = stats.values.some((f) => f.primary !== undefined);
  if (!hasTags) return { primary: stats.values, extra: [] };
  return {
    primary: stats.values.filter((f) => f.primary),
    extra: stats.values.filter((f) => !f.primary),
  };
}

/** The complete report as plain text — "Copy" uses this for a stats message (its own
 * chat body is only a short list/search snippet), so copying always includes every
 * field even while the card itself is still collapsed. */
export function formatStatsAsText(stats: StatsCardData): string {
  return [
    [stats.templateName, stats.campaign].filter(Boolean).join(" · ") || "Stats",
    stats.reportingDate,
    "",
    ...stats.values.map((f) => `${f.label}: ${f.value}`),
  ].join("\n");
}

/** A frozen snapshot of a stats submission, under its own message (like a poll's own
 * options under its question). Values never change once posted — a correction posts
 * its own new card instead. Collapsed by default to its primary metrics; "Show more"
 * expands the same card in place, independently of every other one on the page. */
export function StatsMessage({ stats }: { stats: StatsCardData }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const [expanded, setExpanded] = useState(false);
  const { primary, extra } = splitFields(stats);

  return (
    <div className="clear-both mt-1.5 w-full rounded-xl border border-line bg-sunken/60 p-3 sm:w-[340px]">
      <p className="text-[11px] leading-snug font-semibold [overflow-wrap:anywhere] opacity-70">
        {stats.isCorrection ? t("statsCorrectedTag") : t("statsSubmittedTag")}
        {stats.templateName ? ` · ${stats.templateName}` : ""}
      </p>
      <p className="mt-0.5 text-xs leading-snug [overflow-wrap:anywhere] opacity-70">
        {[stats.campaign, stats.teamName, formatStatsDate(stats.reportingDate, format)]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {primary.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {primary.map((f) => (
            <div key={f.key} className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
              <p className="truncate text-[11px] opacity-70">{f.label}</p>
              <p className="text-[20px] leading-tight font-semibold tabular-nums">{f.value}</p>
            </div>
          ))}
        </div>
      )}
      {extra.length > 0 && (
        <>
          <div
            className="grid grid-rows-[0fr] overflow-hidden transition-[grid-template-rows] duration-200 motion-reduce:transition-none"
            style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
          >
            <div className="mt-2 grid min-h-0 grid-cols-2 gap-1.5 sm:grid-cols-3">
              {extra.map((f) => (
                <div key={f.key} className="rounded-lg border border-line bg-surface px-2.5 py-1.5">
                  <p className="truncate text-[11px] opacity-70">{f.label}</p>
                  <p className="text-sm font-semibold tabular-nums">{f.value}</p>
                </div>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="mt-2 flex items-center gap-1 text-xs font-semibold text-wa-green"
          >
            {expanded ? (
              <>
                {t("showLess")} <ChevronUp className="size-3.5" aria-hidden />
              </>
            ) : (
              <>
                {t("showMore")} <ChevronDown className="size-3.5" aria-hidden />
              </>
            )}
          </button>
        </>
      )}
    </div>
  );
}
