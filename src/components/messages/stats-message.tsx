"use client";

import { useTranslations } from "next-intl";
import type { StatsCardData } from "@/server/message-queries";

/** A frozen snapshot of a stats submission, under its own message (like a poll's own
 * options under its question). Values never change once posted — a correction posts
 * its own new card instead. */
export function StatsMessage({ stats }: { stats: StatsCardData }) {
  const t = useTranslations("messages");

  return (
    <div className="clear-both mt-1.5 flex w-56 flex-col gap-1.5 sm:w-64">
      <p className="text-[11px] font-semibold opacity-70">
        {stats.isCorrection ? t("statsCorrectedTag") : t("statsSubmittedTag")}
        {stats.teamName ? ` · ${stats.teamName}` : ""}
        {stats.campaign ? ` · ${stats.campaign}` : ""}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {stats.values.map((f) => (
          <div
            key={f.key}
            className="rounded-lg border border-black/10 px-2.5 py-1.5 text-sm dark:border-white/15"
          >
            <p className="truncate text-[11px] opacity-70">{f.label}</p>
            <p className="font-semibold">{f.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
