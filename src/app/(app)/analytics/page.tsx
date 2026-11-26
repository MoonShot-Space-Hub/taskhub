import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { groupRows, lateBuckets, weeklyTrend, type GroupRow } from "@/lib/analytics";
import { istDate } from "@/lib/dates";
import { effectiveLevel, hasCompanyView } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { countTasks } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
import { loadVisibleTasks } from "@/server/task-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("analytics"))("title") };
}

type Scope = "mine" | "team" | "company";

/**
 * Analytics (Version 2.0): how work is going — done per week, on time, late tasks, teams
 * and workload. Every number comes from the tasks this person may see (Row Level
 * Security), never from AI. Tapping a tile, team or person opens the task list.
 */
export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("analytics");
  const format = await getFormatter();
  const today = istDate();
  const [all, { teams, people }] = await Promise.all([loadVisibleTasks(56), loadDirectory()]);

  const company = hasCompanyView(me);
  const lead = effectiveLevel(me) === "LEAD";
  // The Manager sees team-wise analytics, never a per-person breakdown that leads to
  // an individual's own tasks (owner, 2026-11-26 audit: management should only ever
  // see team/project-level progress).
  const showPeopleAnalytics = me.accessLevel !== "MANAGER";
  const scopes: Scope[] = ["mine", "team", ...(company ? (["company"] as Scope[]) : [])];
  const { scope: raw } = await searchParams;
  const fallback: Scope = company ? "company" : lead ? "team" : "mine";
  const scope: Scope = scopes.includes(raw as Scope) ? (raw as Scope) : fallback;
  const myTeams = [...new Set([...me.teamIds, ...me.leadTeamIds])];
  const tasks = all.filter((x) =>
    scope === "mine" ? x.ownerId === me.id : scope === "team" ? myTeams.includes(x.teamId) : true,
  );

  const counts = countTasks(tasks, today);
  const trend = weeklyTrend(tasks, today, 8);
  const late = lateBuckets(tasks, today);
  const teamRows = groupRows(tasks, today, (x) => x.teamId);
  const personRows = groupRows(tasks, today, (x) => x.ownerId).slice(0, 15);
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const teamSlug = (id: string) => teams.find((x) => x.id === id)?.slug ?? "";
  const personName = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const last4 = trend.slice(-4);
  const done4 = last4.reduce((s, w) => s + w.done, 0);
  const onTime4 = last4.reduce((s, w) => s + w.onTime, 0);
  const maxBar = Math.max(1, ...trend.map((w) => Math.max(w.done, w.created)));
  const week = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });
  const listView = scope === "mine" ? "mine" : scope === "team" ? "team" : "all";

  const tile = (label: string, value: string | number, tone?: string, href?: string) => {
    const cls = "flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4 shadow-xs";
    const body = (
      <>
        <span className={cn("text-3xl font-bold tabular-nums", tone)}>{value}</span>
        <span className="text-sm text-muted">{label}</span>
      </>
    );
    return href ? (
      <Link href={href} className={cn(cls, "hover:bg-sunken")}>
        {body}
      </Link>
    ) : (
      <div className={cls}>{body}</div>
    );
  };

  const table = (
    rows: GroupRow[],
    nameOf: (id: string) => string,
    hrefOf: (id: string) => string,
  ) => (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="border-b border-line bg-sunken text-left text-muted">
          <tr>
            <th scope="col" className="px-3 py-2">
              {t("name")}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              {t("open")}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              {t("overdue")}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              {t("blocked")}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              {t("doneWeek")}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              {t("onTime")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-line last:border-0">
              <td className="px-3 py-1 font-semibold">
                <Link
                  href={hrefOf(r.id)}
                  className="inline-flex min-h-11 items-center hover:text-ink hover:underline"
                >
                  {nameOf(r.id)}
                </Link>
              </td>
              <td className="px-3 py-1 text-right tabular-nums">{r.open}</td>
              <td
                className={cn(
                  "px-3 py-1 text-right tabular-nums",
                  r.overdue > 0 && "font-bold text-red",
                )}
              >
                {r.overdue}
              </td>
              <td className="px-3 py-1 text-right tabular-nums">{r.blocked}</td>
              <td className="px-3 py-1 text-right tabular-nums">{r.doneThisWeek}</td>
              <td className="px-3 py-1 text-right tabular-nums">
                {r.onTimePct === null ? "—" : `${r.onTimePct}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </div>

      <nav aria-label={t("scope")} className="inline-flex self-start rounded-xl bg-sunken p-1">
        {scopes.map((s) => (
          <Link
            key={s}
            href={`/analytics?scope=${s}`}
            aria-current={scope === s ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-lg px-4 font-semibold",
              scope === s ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-text",
            )}
          >
            {t(`scopes.${s}`)}
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tile(t("open"), counts.open, undefined, `/tasks?view=${listView}&show=open`)}
        {tile(
          t("overdue"),
          counts.overdue,
          counts.overdue ? "text-red" : undefined,
          `/tasks?view=${listView}&show=overdue`,
        )}
        {tile(t("blocked"), counts.blocked, undefined, `/tasks?view=${listView}&show=blocked`)}
        {tile(t("doneWeek"), counts.doneThisWeek, "text-green")}
        {tile(t("onTime4"), done4 ? `${Math.round((onTime4 / done4) * 100)}%` : "—")}
      </div>

      <section aria-labelledby="trend">
        <h2 id="trend" className="mb-2 text-lg font-bold">
          {t("trendTitle")}
        </h2>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex h-48 items-end gap-1 sm:gap-4" aria-hidden>
            {trend.map((w) => (
              <div
                key={w.weekStart}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              >
                <span className="text-xs font-bold tabular-nums">{w.done}</span>
                <div className="flex h-3/4 w-full items-end justify-center gap-0.5">
                  <span
                    className="w-1/2 max-w-6 rounded-t bg-ink/25"
                    style={{ height: `${(w.created / maxBar) * 100}%` }}
                  />
                  <span
                    className="relative w-1/2 max-w-6 rounded-t bg-ink"
                    style={{ height: `${(w.done / maxBar) * 100}%` }}
                  >
                    <span
                      className="absolute inset-x-0 bottom-0 rounded-t bg-green"
                      style={{ height: w.done ? `${(w.onTime / w.done) * 100}%` : 0 }}
                    />
                  </span>
                </div>
                <span className="text-[10px] whitespace-nowrap text-muted sm:text-[11px]">
                  {week(w.weekStart)}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span>
              <span className="mr-1 inline-block size-3 rounded-sm bg-ink/25 align-middle" />
              {t("legendNew")}
            </span>
            <span>
              <span className="mr-1 inline-block size-3 rounded-sm bg-ink align-middle" />
              {t("legendDone")}
            </span>
            <span>
              <span className="mr-1 inline-block size-3 rounded-sm bg-green align-middle" />
              {t("legendOnTime")}
            </span>
          </p>
          {/* The same numbers in words, for screen readers. */}
          <ul className="sr-only">
            {trend.map((w) => (
              <li key={w.weekStart}>
                {t("weekLine", {
                  week: week(w.weekStart),
                  created: w.created,
                  done: w.done,
                  onTime: w.onTime,
                })}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="late">
        <h2 id="late" className="mb-2 text-lg font-bold">
          {t("lateTitle")}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(Object.entries(late) as [keyof typeof late, number][]).map(([k, n]) => (
            <li key={k} className="rounded-2xl border border-line bg-surface p-3">
              <span className={cn("block text-2xl font-bold tabular-nums", n > 0 && "text-red")}>
                {n}
              </span>
              <span className="text-sm text-muted">{t(`lateBy.${k}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      {scope !== "mine" && teamRows.length > 0 && (
        <section aria-labelledby="teams">
          <h2 id="teams" className="mb-2 text-lg font-bold">
            {t("teamsTitle")}
          </h2>
          {table(
            teamRows,
            teamName,
            (id) => `/tasks?view=${scope === "company" ? "all" : "team"}&team=${teamSlug(id)}`,
          )}
        </section>
      )}

      {scope !== "mine" && showPeopleAnalytics && personRows.length > 0 && (
        <section aria-labelledby="people">
          <h2 id="people" className="mb-2 text-lg font-bold">
            {t("peopleTitle")}
          </h2>
          {table(personRows, personName, (id) => `/tasks?person=${id}`)}
        </section>
      )}
    </div>
  );
}
