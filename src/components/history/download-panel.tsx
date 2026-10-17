"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { historyQuery, KINDS, type Kind } from "@/lib/history-params";
import type { Period } from "@/lib/periods";
import { cn } from "@/lib/utils";

/** Pick what to download, then Excel or PDF. Uses the period and scope on screen. */
export function DownloadPanel({
  period,
  range,
  scope,
}: {
  period: Period;
  range: { from: string; to: string };
  scope: string;
}) {
  const t = useTranslations("history");
  const [kinds, setKinds] = useState<Kind[]>([...KINDS]);
  const query = historyQuery({ period, range, scope, kinds });
  const disabled = kinds.length === 0;

  const toggle = (k: Kind) =>
    setKinds((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]));

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Download className="size-5" aria-hidden />
        {t("download")}
      </h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm text-muted">{t("whatToDownload")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <label
              key={k}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 font-semibold",
                kinds.includes(k) ? "border-ink bg-ink/10 text-ink" : "border-line",
              )}
            >
              <input
                type="checkbox"
                checked={kinds.includes(k)}
                onChange={() => toggle(k)}
                className="size-5 accent-[var(--ink)]"
              />
              {t(`kinds.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-muted">{t("periodNote", { from: range.from, to: range.to })}</p>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={disabled ? undefined : `/api/export?${query}`}
          aria-disabled={disabled}
          className={cn(
            "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-green px-3 font-semibold text-white",
            disabled && "pointer-events-none opacity-50",
          )}
        >
          <FileSpreadsheet className="size-5" aria-hidden />
          {t("excel")}
        </a>
        <a
          href={disabled ? undefined : `/print/history?${query}`}
          target="_blank"
          rel="noopener"
          aria-disabled={disabled}
          className={cn(
            "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-red px-3 font-semibold text-white",
            disabled && "pointer-events-none opacity-50",
          )}
        >
          <FileText className="size-5" aria-hidden />
          {t("pdf")}
        </a>
      </div>
      <p className="text-xs text-muted">{t("recorded")}</p>
    </section>
  );
}
