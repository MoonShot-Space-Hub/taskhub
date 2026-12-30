"use client";

import {
  CalendarClock,
  ExternalLink,
  Landmark,
  Megaphone,
  Newspaper,
  Play,
  Plus,
  TrendingUp,
  Trash2,
  Video,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { removeUpdateItemAction } from "@/app/(app)/news/actions";
import { NewsView } from "@/components/news/news-view";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { NewsItem } from "@/lib/research-news";
import {
  trendLink,
  UPDATE_TABS,
  type Indicator,
  type Trend,
  type UpdateItem,
  type UpdateKind,
  type UpdateTab,
} from "@/lib/updates";
import { youtubeId, youtubeThumbnail } from "@/lib/video-links";
import { AddUpdateSheet } from "./add-update-sheet";
import { Chip } from "./chip";
import { EconomicCalendar } from "./economic-calendar";

type Feed<T> = { at: string; items: T[] } | null;

const ICONS: Record<UpdateTab, ReactNode> = {
  calendar: <CalendarClock className="size-4" aria-hidden />,
  videos: <Video className="size-4" aria-hidden />,
  data: <Landmark className="size-4" aria-hidden />,
  marketing: <Megaphone className="size-4" aria-hidden />,
  trends: <TrendingUp className="size-4" aria-hidden />,
  news: <Newspaper className="size-4" aria-hidden />,
};
/** What the "Add" button adds on each tab. */
const ADDS: Partial<Record<UpdateTab, UpdateKind>> = {
  videos: "video",
  data: "data",
  marketing: "marketing",
};
const OFFICIAL = [
  { name: "MoSPI", href: "https://www.mospi.gov.in/" },
  { name: "RBI data", href: "https://data.rbi.org.in/" },
  { name: "SEBI", href: "https://www.sebi.gov.in/statistics.html" },
  { name: "data.gov.in", href: "https://www.data.gov.in/" },
];
const card = "glass rounded-2xl border border-line p-4 shadow-xs";
const out = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;

/** Knowledge → Updates. The calendar opens first; headlines only for those who get them. */
export function UpdatesView({
  initialTab,
  news,
  items,
  trends,
  indicators,
  teams,
  adderNames,
  meId,
  canAdd,
  superAdmin,
}: {
  initialTab: UpdateTab;
  news: NewsItem[];
  items: UpdateItem[];
  trends: Feed<Trend>;
  indicators: Feed<Indicator>;
  teams: { id: string; name: string }[];
  adderNames: Record<string, string>;
  meId: string;
  canAdd: boolean;
  superAdmin: boolean;
}) {
  const t = useTranslations("news");
  const format = useFormatter();
  const tabs = UPDATE_TABS.filter((x) => x !== "news" || news.length > 0);
  const [picked, setPicked] = useState(initialTab);
  const tab = tabs.includes(picked) ? picked : "calendar";
  const [adding, setAdding] = useState<UpdateKind | null>(null);
  const [removing, startRemoving] = useTransition();
  const adds = canAdd ? ADDS[tab] : undefined;

  function open(next: UpdateTab) {
    setPicked(next);
    // Keeps the tab after a refresh, without loading the page again.
    window.history.replaceState(null, "", next === "calendar" ? "/news" : `/news?tab=${next}`);
  }

  function remove(item: UpdateItem) {
    if (!window.confirm(t("removeConfirm", { title: item.title }))) return;
    startRemoving(async () => {
      const result = await removeUpdateItemAction(item.id);
      if (result.ok) toast.success(t("removed"));
      else toast.error(t("add.errors.generic"));
    });
  }

  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const removeButton = (item: UpdateItem) =>
    (superAdmin || item.createdBy === meId) && (
      <button
        type="button"
        disabled={removing}
        onClick={() => remove(item)}
        aria-label={t("remove", { title: item.title })}
        className="-my-2 -mr-2 ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-red"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    );
  const addedBy = (item: UpdateItem) =>
    t("addedBy", { name: adderNames[item.createdBy] ?? "—", date: day(item.createdAt) });
  const empty = (text: string) => (
    <p className="glass rounded-2xl border border-dashed border-line p-8 text-center text-muted">
      {text}
    </p>
  );

  const videos = items.filter((i) => i.kind === "video");
  const stats = (kind: UpdateKind) => items.filter((i) => i.kind === kind);

  const statCards = (list: UpdateItem[]) => (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {list.map((s) => (
        <li key={s.id} className={`${card} flex flex-col gap-1`}>
          <p className="text-sm font-medium [overflow-wrap:anywhere] text-muted">{s.title}</p>
          <p className="text-2xl font-bold [overflow-wrap:anywhere]">{s.value}</p>
          {s.note && <p className="text-sm [overflow-wrap:anywhere]">{s.note}</p>}
          <div className="mt-auto flex items-center gap-2 pt-1 text-sm text-muted">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {s.url ? (
                <a href={s.url} {...out} className="font-semibold underline">
                  {s.source}
                </a>
              ) : (
                s.source
              )}
              <span className="block text-xs">{addedBy(s)}</span>
            </span>
            {removeButton(s)}
          </div>
        </li>
      ))}
    </ul>
  );

  const figure = (key: Indicator["key"], value: number) =>
    key === "population"
      ? t("crore", { value: format.number(value / 1e7, { maximumFractionDigits: 1 }) })
      : key === "incomePerPerson"
        ? `$${format.number(value, { maximumFractionDigits: 0 })}`
        : `${format.number(value, { maximumFractionDigits: 1 })}%`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="news"
        title={t("title")}
        subtitle={t("intro")}
        actions={
          adds && (
            <Button onClick={() => setAdding(adds)}>
              <Plus aria-hidden /> {t(`add.button.${adds}`)}
            </Button>
          )
        }
      />
      <div className="-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {tabs.map((x) => (
          <Chip key={x} on={tab === x} onClick={() => open(x)}>
            {ICONS[x]} {t(`tabs.${x}`)}
          </Chip>
        ))}
      </div>

      {tab === "calendar" && <EconomicCalendar />}

      {tab === "videos" &&
        (videos.length === 0 ? (
          empty(canAdd ? t("noVideosAdd") : t("noVideos"))
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {videos.map((v) => {
              const id = youtubeId(v.url!);
              return (
                <li key={v.id} className={`${card} flex flex-col gap-2`}>
                  <a href={v.url!} {...out} className="group flex flex-col gap-2">
                    <span className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-sunken">
                      {id && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={youtubeThumbnail(id)}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 size-full object-cover"
                        />
                      )}
                      <span className="relative flex size-12 items-center justify-center rounded-full bg-black/60 text-white">
                        <Play className="size-5 fill-current" aria-hidden />
                      </span>
                    </span>
                    <span className="font-semibold [overflow-wrap:anywhere] group-hover:underline">
                      {v.title}
                    </span>
                  </a>
                  {v.note && (
                    <p className="text-sm [overflow-wrap:anywhere] text-muted">{v.note}</p>
                  )}
                  <div className="mt-auto flex items-center gap-2 text-xs text-muted">
                    {addedBy(v)}
                    {removeButton(v)}
                  </div>
                </li>
              );
            })}
          </ul>
        ))}

      {tab === "data" && (
        <>
          {stats("data").length > 0 && statCards(stats("data"))}
          {indicators ? (
            <section className="flex flex-col gap-2">
              <h2 className="font-semibold">{t("india")}</h2>
              <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {indicators.items.map((i) => (
                  <li key={i.key} className={`${card} flex flex-col gap-1`}>
                    <p className="text-sm font-medium text-muted">{t(`indicators.${i.key}`)}</p>
                    <p className="text-2xl font-bold">{figure(i.key, i.value)}</p>
                    <p className="mt-auto text-sm text-muted">
                      {i.year}
                      {i.previous &&
                        ` · ${t("before", { year: i.previous.year, value: figure(i.key, i.previous.value) })}`}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">
                {t("indiaSource")}{" "}
                <a
                  href="https://data.worldbank.org/country/india"
                  {...out}
                  className="font-semibold underline"
                >
                  World Bank
                </a>
              </p>
            </section>
          ) : (
            empty(t("unavailable"))
          )}
          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">{t("official")}</h2>
            <div className="flex flex-wrap gap-2">
              {OFFICIAL.map((o) => (
                <a
                  key={o.href}
                  href={o.href}
                  {...out}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 font-semibold hover:bg-sunken"
                >
                  {o.name} <ExternalLink className="size-4 text-muted" aria-hidden />
                </a>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === "marketing" &&
        (stats("marketing").length === 0
          ? empty(canAdd ? t("noMarketingAdd") : t("noMarketing"))
          : statCards(stats("marketing")))}

      {tab === "trends" &&
        (trends ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">{t("trending")}</h2>
            <ol className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {trends.items.map((x, i) => (
                <li key={x.term}>
                  <a
                    href={trendLink(x.term)}
                    {...out}
                    className="glass flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 py-2 hover:bg-sunken"
                  >
                    <span className="w-6 shrink-0 text-center font-bold text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                      {x.term}
                    </span>
                    {x.searches && (
                      <span className="shrink-0 text-sm text-muted">
                        {t("searches", { count: x.searches })}
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ol>
            <p className="text-sm text-muted">
              {t("trendsSource", {
                time: format.dateTime(new Date(trends.at), {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                }),
              })}
            </p>
          </section>
        ) : (
          empty(t("unavailable"))
        ))}

      {tab === "news" && <NewsView news={news} />}

      {adding && <AddUpdateSheet kind={adding} teams={teams} onClose={() => setAdding(null)} />}
    </div>
  );
}
