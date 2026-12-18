"use client";

import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ImageLightbox, type LightboxImage } from "@/components/ui/image-lightbox";
import { statsDayLabel } from "@/lib/stats-dates";
import { cn } from "@/lib/utils";
import type { StatsEntry } from "@/server/stats";

const photoSrc = (id: string, download = false) =>
  `/api/stats/photos/${id}${download ? "?download=1" : ""}`;

/**
 * Generate report → "Each entry" (owner, 2026-12-18, Ads: "in the report we have all
 * the things"): every entry sent, newest first — who, which day and
 * campaign, every number typed in, every worked-out column (CPL, CAC, ROAS, PNL…) and
 * the photos sent with it. Tapping a photo opens it full screen.
 */
export function StatsEntries({
  entries,
  names,
}: {
  entries: StatsEntry[];
  names: Record<string, string>;
}) {
  const t = useTranslations("stats");
  const [viewer, setViewer] = useState<{ images: LightboxImage[]; index: number } | null>(null);

  if (entries.length === 0) return <p className="text-sm text-muted">{t("noneInRange")}</p>;

  const photoCount = entries.reduce((n, e) => n + e.photos.length, 0);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        {t("entriesSummary", { entries: entries.length, photos: photoCount })}
      </p>
      {entries.map((e) => {
        const who = names[e.employeeId] ?? "—";
        const images: LightboxImage[] = e.photos.map((p) => ({
          src: photoSrc(p.id),
          alt: p.name,
          downloadHref: photoSrc(p.id, true),
          sender: who,
          sentAt: statsDayLabel(e.reportingDate),
          caption: e.campaign || undefined,
        }));
        return (
          <article
            key={e.submissionId}
            className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-xs"
          >
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="font-semibold">{who}</p>
              <p className="text-sm text-muted">
                {statsDayLabel(e.reportingDate)}
                {e.campaign && ` · ${e.campaign}`}
              </p>
              {e.photos.length > 0 && (
                <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted">
                  <Camera className="size-3.5" aria-hidden />
                  {t("photoCount", { count: e.photos.length })}
                </span>
              )}
            </header>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {e.cells.map((c) => (
                <div
                  key={c.key}
                  className={cn(
                    "rounded-xl border px-3 py-2",
                    c.calculated ? "border-ink/20 bg-ink/5" : "border-line bg-surface",
                  )}
                >
                  <dt className="truncate text-xs text-muted">{c.label}</dt>
                  <dd
                    className={cn(
                      "font-semibold tabular-nums",
                      c.calculated && c.value.startsWith("-") && "text-red",
                    )}
                  >
                    {c.value}
                  </dd>
                </div>
              ))}
            </dl>
            {e.photos.length > 0 && (
              <div className="flex flex-wrap gap-2" data-no-print>
                {e.photos.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setViewer({ images, index: i })}
                    aria-label={t("openPhoto", { name: p.name })}
                    className="size-20 overflow-hidden rounded-xl border border-line bg-sunken sm:size-24"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoSrc(p.id)}
                      alt={p.name}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </article>
        );
      })}
      {viewer && (
        <ImageLightbox
          images={viewer.images}
          index={viewer.index}
          onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
