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
    const entered = stats.values.filter((f) => !f.calc);
    const results = stats.values.filter((f) => f.calc);
    return (
      <div className="clear-both mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 shadow-xs sm:w-[400px]">
        <CardHead stats={stats} />
        {[entered, results].map(
          (group, gi) =>
            group.length > 0 && (
              <div key={gi} className="mt-2">
                {gi === 1 && (
                  <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                    {t("statsResults")}
                  </p>
                )}
                <dl className="grid grid-cols-1 gap-x-5 border-t border-line pt-1 sm:grid-cols-2">
                  {group.map((f) => (
                    <div key={f.key} className="flex items-baseline justify-between gap-2 py-0.5">
                      <dt className="min-w-0 truncate text-[13px] text-muted">{f.label}</dt>
                      <dd
                        className={cn(
                          "shrink-0 text-[13px] font-semibold tabular-nums",
                          gi === 1 && "text-ink",
                          String(f.value).startsWith("-") && "text-red",
                        )}
                      >
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ),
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
