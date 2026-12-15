"use client";

import { ExternalLink, Newspaper, Sparkles } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { type NewsItem, newsDepartments } from "@/lib/research-news";
import { cn } from "@/lib/utils";

const ALL = "all";
const PAGE_SIZE = 30;

/** News list: department chips + search, newest first. Text is shown as plain text only. */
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
      {departments.length > 0 && (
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
          <p className="text-sm text-muted">{t("count", { count: visible.length })}</p>
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {visible.slice(0, shown).map((n) => (
              <li key={n.id}>
                <article className="glass flex h-full flex-col gap-2 rounded-2xl border border-line p-4 shadow-xs">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    <span className="rounded-full bg-sunken px-2.5 py-0.5 font-semibold text-text">
                      {n.department}
                    </span>
                    {n.category && <span>{n.category}</span>}
                  </p>
                  <h2 className="flex items-start gap-2 font-semibold [overflow-wrap:anywhere]">
                    <Newspaper className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
                    <span className="flex-1">{n.title}</span>
                  </h2>
                  {n.summary && n.summary !== n.title && (
                    <p className="line-clamp-4 text-sm [overflow-wrap:anywhere]">{n.summary}</p>
                  )}
                  {n.takeaways.length > 0 && (
                    <div className="text-sm">
                      <p className="font-semibold">{t("keyPoints")}</p>
                      <ul className="ml-5 list-disc">
                        {n.takeaways.map((k, i) => (
                          <li key={i} className="[overflow-wrap:anywhere]">
                            {k}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {n.whyItMatters && (
                    <p className="text-sm [overflow-wrap:anywhere]">
                      <span className="font-semibold">{t("whyItMatters")}: </span>
                      {n.whyItMatters}
                    </p>
                  )}
                  {n.notice && <p className="text-xs text-muted italic">{n.notice}</p>}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-sm text-muted">
                      {n.source} ·{" "}
                      {format.dateTime(new Date(n.publishedAt), {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      {n.aiGenerated && (
                        <span className="ml-2 inline-flex items-center gap-1">
                          <Sparkles className="size-3.5" aria-hidden />
                          {t("aiSummary")}
                        </span>
                      )}
                    </span>
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline"
                    >
                      {t("read")} <ExternalLink className="size-4" aria-hidden />
                    </a>
                  </div>
                </article>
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
