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
            className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5"
          >
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold">{who}</p>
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
            {/* Typed-in numbers, then the worked-out ones, as short "name value" lines. */}
            {[e.cells.filter((c) => !c.calculated), e.cells.filter((c) => c.calculated)].map(
              (group, gi) =>
                group.length > 0 && (
                  <dl
                    key={gi}
                    className={cn(
                      "grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3",
                      gi === 1 && "border-t border-line pt-1.5",
                    )}
                  >
                    {group.map((c) => (
                      <div key={c.key} className="flex items-baseline justify-between gap-3 py-0.5">
                        <dt className="min-w-0 truncate text-muted">{c.label}</dt>
                        <dd
                          className={cn(
                            "shrink-0 font-semibold tabular-nums",
                            c.calculated && "text-ink",
                            c.calculated && c.value.startsWith("-") && "text-red",
                          )}
                        >
                          {c.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ),
            )}
            {e.photos.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1" data-no-print>
                {e.photos.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setViewer({ images, index: i })}
                    aria-label={t("openPhoto", { name: p.name })}
                    className="size-14 overflow-hidden rounded-lg border border-line bg-sunken"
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
