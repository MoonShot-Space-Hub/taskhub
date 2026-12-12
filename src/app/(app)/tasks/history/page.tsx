import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { DownloadPanel } from "@/components/history/download-panel";
import { HistoryTable } from "@/components/history/history-table";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import { historyQuery, readHistoryParams } from "@/lib/history-params";
import { PERIODS } from "@/lib/periods";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";
import { allowedScopes, loadHistory } from "@/server/history";
import { historyTables } from "@/server/history-export";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("history"))("title") };
}

/** Past work for a week / month / chosen dates, with Excel and PDF download. */
export default async function HistoryPage({ searchParams }: PageProps<"/tasks/history">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("history");
  const tph = await getTranslations("pageHeader");
  const params = await searchParams;
  const scopes = allowedScopes(me);
  const { period, range, scope } = readHistoryParams(params, scopes);
  const history = await loadHistory(me, range, scope);
  const tables = await historyTables(history, ["tasks", "routine", "meetings", "reminders"]);

  const done = history.tasks.filter(
    (x) => x.doneOn && x.doneOn >= range.from && x.doneOn <= range.to,
  );
  const onTime = done.filter((x) => x.onTime).length;
  const routineDone = history.routine.filter((r) => r.done).length;
  const tiles = [
    { label: t("tiles.done"), value: String(done.length) },
    {
      label: t("tiles.onTime"),
      value: done.length ? `${Math.round((onTime / done.length) * 100)}%` : "—",
    },
    {
      label: t("tiles.routine"),
      value: history.routine.length
        ? `${Math.round((routineDone / history.routine.length) * 100)}%`
        : "—",
    },
    { label: t("tiles.meetings"), value: String(history.meetings.length) },
  ];

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
      active ? "border-ink bg-ink text-ink-foreground" : "border-line bg-surface hover:bg-sunken",
    );
  const link = (changes: { period?: (typeof PERIODS)[number]; scope?: string }) =>
    `/tasks/history?${historyQuery({
      period: changes.period ?? period,
      range,
      scope: changes.scope ?? scope,
    })}`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="history"
        title={t("title")}
        subtitle={tph("history")}
        actions={<ListCalendarSwitch current="history" />}
      />

      <nav className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={t("period")}>
        {PERIODS.filter((p) => p !== "custom").map((p) => (
          <Link
            key={p}
            href={link({ period: p })}
            aria-current={period === p ? "page" : undefined}
            className={chip(period === p)}
          >
            {t(`periods.${p}`)}
          </Link>
        ))}
      </nav>
      <form action="/tasks/history" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="period" value="custom" />
        <input type="hidden" name="scope" value={scope} />
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t("from")}
          <input
            type="date"
            name="from"
            defaultValue={range.from}
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-base text-text"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          {t("to")}
          <input
            type="date"
            name="to"
            defaultValue={range.to}
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-base text-text"
          />
        </label>
        <button type="submit" className={chip(period === "custom")}>
          {t("show")}
        </button>
      </form>

      {scopes.length > 1 && (
        <nav className="flex gap-2" aria-label={t("whose")}>
          {scopes.map((s) => (
            <Link
              key={s}
              href={link({ scope: s })}
              aria-current={scope === s ? "page" : undefined}
              className={chip(scope === s)}
            >
              {t(`scopes.${s}`)}
            </Link>
          ))}
        </nav>
      )}

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.label} className="glass rounded-2xl border border-line p-4">
            <p className="text-3xl font-bold tabular-nums">{tile.value}</p>
            <p className="text-sm text-muted">{tile.label}</p>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {tables.map((sheet) => (
            <HistoryTable
              key={sheet.name}
              title={sheet.name}
              rows={sheet.rows}
              empty={t("nothing")}
            />
          ))}
        </div>
        <div className="lg:sticky lg:top-6">
          <DownloadPanel period={period} range={range} scope={scope} />
        </div>
      </div>
    </div>
  );
}
