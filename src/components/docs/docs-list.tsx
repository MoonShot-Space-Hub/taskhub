"use client";

import { FileText, Pin, Plus } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { DocSummary } from "@/server/docs";

const COMPANY = "company";

/** All pages I may read: company-wide and my teams', with search and a place filter. */
export function DocsList({
  docs,
  places,
  canAdd,
}: {
  docs: DocSummary[];
  /** Company-wide first, then teams that have pages or that I can add to. */
  places: { id: string; name: string }[];
  canAdd: boolean;
}) {
  const t = useTranslations("docs");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState("all");
  const [archived, setArchived] = useState(false);

  const q = query.trim().toLowerCase();
  const visible = docs.filter(
    (d) =>
      d.archived === archived &&
      (place === "all" || (place === COMPANY ? d.teamId === null : d.teamId === place)) &&
      (!q || d.title.toLowerCase().includes(q)),
  );
  const placeName = (id: string | null) =>
    id === null ? t("companyWide") : (places.find((p) => p.id === id)?.name ?? "—");
  const archivedCount = docs.filter((d) => d.archived).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        {canAdd && (
          <Link
            href="/docs/new"
            className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-ink-foreground hover:opacity-90"
          >
            <Plus className="size-5" aria-hidden /> {t("newPage")}
          </Link>
        )}
      </div>
      <p className="-mt-2 text-muted">{t("intro")}</p>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("search")}
        aria-label={t("search")}
      />
      <div className="-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {[
          { id: "all", name: t("all") },
          { id: COMPANY, name: t("companyWide") },
          ...places.filter((p) => p.id !== COMPANY),
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={place === p.id}
            onClick={() => setPlace(p.id)}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
              place === p.id
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            {p.name}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-muted">
          {docs.length === 0 ? t("none") : t("noMatch")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {visible.map((d) => (
            <li key={d.id}>
              <Link
                href={`/docs/${d.id}`}
                className="flex h-full flex-col gap-1.5 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken"
              >
                <span className="flex items-start gap-2 font-semibold [overflow-wrap:anywhere]">
                  <FileText className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
                  <span className="flex-1">{d.title}</span>
                  {d.pinned && (
                    <Pin className="size-4 shrink-0 text-muted" aria-label={t("pinned")} />
                  )}
                </span>
                <span className="text-sm text-muted">
                  {placeName(d.teamId)} ·{" "}
                  {format.dateTime(new Date(d.updatedAt), { day: "numeric", month: "short" })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(archivedCount > 0 || archived) && (
        <button
          type="button"
          onClick={() => setArchived((a) => !a)}
          className="min-h-11 self-start font-semibold text-ink underline"
        >
          {archived ? t("backToPages") : t("archivedCount", { count: archivedCount })}
        </button>
      )}
    </div>
  );
}
