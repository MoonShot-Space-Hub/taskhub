"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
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
export function StatsMessage({
  stats,
  defaultExpanded = false,
}: {
  stats: StatsCardData;
  /** Previews open fully, so every number can be checked at once. */
  defaultExpanded?: boolean;
}) {
  const t = useTranslations("messages");
  const [expanded, setExpanded] = useState(defaultExpanded);
  const { primary, extra } = splitFields(stats);
  // A card with worked-out numbers (Ads: CPL, ROAS…) is a small report: what was
  // entered, then the results, all shown, two columns wide (owner, 2026-12-18: "too big").
  const hasResults = stats.values.some((f) => f.calc);
  if (hasResults) {
    // Laid out like the Ads team's own campaign sheet (owner, 2026-12-22): a bordered
    // two-column table, name and campaign on top, typed-in numbers first, then the
    // worked-out ones shaded, a loss in red. Rows the team didn't tick for the summary
    // wait under "Show more".
    const rows = expanded ? stats.values : primary;
    const hidden = stats.values.length - primary.length;
    return (
      <div className="clear-both mt-1.5 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-xs sm:w-[380px]">
        <div className="grid grid-cols-2 border-b border-line bg-[color-mix(in_srgb,var(--haldi)_14%,var(--surface))] text-center text-[13px] font-bold">
          <p className="border-r border-line px-2 py-1.5 [overflow-wrap:anywhere]">
            {stats.templateName || t("statsTitle")}
          </p>
          <p className="px-2 py-1.5 [overflow-wrap:anywhere]">{stats.campaign || stats.teamName}</p>
        </div>
        <SheetDate stats={stats} />
        <dl>
          {rows.map((f) => {
            const negative = String(f.value).startsWith("-");
            return (
              <div
                key={f.key}
                className={cn(
                  "grid grid-cols-2 border-b border-line text-[13px] last:border-b-0",
                  negative
                    ? "bg-[color-mix(in_srgb,var(--red)_12%,var(--surface))]"
                    : f.calc && "bg-[color-mix(in_srgb,var(--green)_10%,var(--surface))]",
                )}
              >
                <dt
                  className={cn(
                    "border-r border-line px-2 py-1 text-center [overflow-wrap:anywhere]",
                    f.calc && "font-semibold",
                  )}
                >
                  {f.label}
                </dt>
                <dd
                  className={cn(
                    "px-2 py-1 text-center tabular-nums",
                    f.calc && "font-bold",
                    negative && "text-red",
                  )}
                >
                  {f.value}
                </dd>
              </div>
            );
          })}
        </dl>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex w-full items-center justify-center gap-1 border-t border-line py-1.5 text-xs font-semibold text-wa-green"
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
        )}
      </div>
    );
  }

  return (
    <div className="clear-both mt-1.5 w-full rounded-xl border border-line bg-surface p-3 shadow-xs sm:w-[340px]">
      <CardHead stats={stats} />
      {/* A plain list, label on the left and number on the right (owner, 2026-12-18:
          "structured, easy to understand", not boxes). */}
      {primary.length > 0 && (
        <dl className="mt-2 divide-y divide-line border-t border-line">
          {primary.map((f) => (
            <Row key={f.key} label={f.label} value={f.value} />
          ))}
        </dl>
      )}
      {extra.length > 0 && (
        <>
          <div
            className="grid grid-rows-[0fr] overflow-hidden transition-[grid-template-rows] duration-200 motion-reduce:transition-none"
            style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
          >
            <dl className="min-h-0 divide-y divide-line border-t border-line">
              {extra.map((f) => (
                <Row key={f.key} label={f.label} value={f.value} />
              ))}
            </dl>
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

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="min-w-0 text-[13px] [overflow-wrap:anywhere] text-muted">{label}</dt>
      <dd className="shrink-0 text-right text-[13px] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function CardHead({ stats }: { stats: StatsCardData }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  return (
    <>
      <p className="text-[11px] leading-snug font-semibold text-muted">
        {stats.isCorrection ? t("statsCorrectedTag") : t("statsSubmittedTag")}
      </p>
      {stats.templateName && (
        <p className="mt-0.5 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">
          {stats.templateName}
        </p>
      )}
      <p className="mt-0.5 text-xs leading-snug [overflow-wrap:anywhere] text-muted">
        {[stats.campaign, stats.teamName, formatStatsDate(stats.reportingDate, format)]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

/** The sheet card's second line: sent / corrected, team and the day. */
function SheetDate({ stats }: { stats: StatsCardData }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  return (
    <p className="border-b border-line px-2 py-1 text-center text-[11px] text-muted">
      {[
        stats.isCorrection ? t("statsCorrectedTag") : t("statsSubmittedTag"),
        stats.campaign ? stats.teamName : null,
        formatStatsDate(stats.reportingDate, format),
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}
