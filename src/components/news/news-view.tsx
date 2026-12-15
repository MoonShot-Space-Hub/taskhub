"use client";

import { ExternalLink } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { type NewsItem, newsDepartments } from "@/lib/research-news";
import { cn } from "@/lib/utils";

const ALL = "all";
const PAGE_SIZE = 30;

/**
 * News: the last 24 hours of headlines for my departments (Super Admin: all), newest
 * first. Each card is one link to the story. Every card has the same height (title and
 * subtitle space is reserved), so the grid never jumps. Text is plain text only.
 */
export function NewsView({ news }: { news: NewsItem[] }) {
  const t = useTranslations("news");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState(ALL);
  const [shown, setShown] = useState(PAGE_SIZE);

  const departments = newsDepartments(news);
  const q = query.trim().toLowerCase();
  const visible = news.filter(
    (n) =>
      (department === ALL || n.department === department) &&
      (!q ||
        n.title.toLowerCase().includes(q) ||
        (n.summary ?? "").toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q)),
  );

  const pick = (d: string) => {
    setDepartment(d);
    setShown(PAGE_SIZE);
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="news"
        title={t("title")}
        subtitle={t("intro")}
        stats={news.length > 0 ? [{ label: t("stories"), value: news.length }] : undefined}
      />
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE_SIZE);
        }}
        placeholder={t("search")}
        aria-label={t("search")}
      />
      {departments.length > 1 && (
        <div className="-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
          {[ALL, ...departments].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={department === d}
              onClick={() => pick(d)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
                department === d
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {d === ALL ? t("all") : d}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="glass rounded-2xl border border-dashed border-line p-8 text-center text-muted">
          {news.length === 0 ? t("none") : t("noMatch")}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {visible.slice(0, shown).map((n) => (
              <li key={n.id}>
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="group focus-visible:outline-focus glass flex h-full flex-col gap-1.5 rounded-2xl border border-line p-4 shadow-xs hover:bg-sunken focus-visible:outline-2"
                >
                  <h2 className="line-clamp-2 min-h-12 font-semibold [overflow-wrap:anywhere] group-hover:underline">
                    {n.title}
                  </h2>
                  <p className="line-clamp-2 min-h-10 text-sm [overflow-wrap:anywhere] text-muted">
                    {n.summary}
                  </p>
                  <p className="mt-auto flex items-center gap-1.5 pt-1 text-sm text-muted">
                    <span className="truncate">{n.source}</span>
                    <span aria-hidden>·</span>
                    <time dateTime={n.publishedAt} className="shrink-0">
                      {format.dateTime(new Date(n.publishedAt), {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </time>
                    <ExternalLink className="ml-auto size-4 shrink-0" aria-label={t("read")} />
                  </p>
                </a>
              </li>
            ))}
          </ul>
          {visible.length > shown && (
            <button
              type="button"
              onClick={() => setShown((s) => s + PAGE_SIZE)}
              className="min-h-11 self-center rounded-2xl border border-line bg-surface px-5 font-semibold hover:bg-sunken"
            >
              {t("showMore")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
