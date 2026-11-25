"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { TaskItem } from "@/components/tasks/task-list";
import type { AccessLevel } from "@/lib/permissions";
import type { TaskRow } from "@/lib/tasks/model";
import { PeopleLoad, Section, TeamTable, Tile, type PersonRow, type TeamRow } from "./parts";

type Summary = {
  ownerKpis: {
    doneThisWeek: number;
    doneLastWeek: number;
    onTimeThisWeek: number | null;
    onTimeLastWeek: number | null;
    overdue: number;
    blocked: number;
  } | null;
  peopleAccessGroups:
    | {
        label: "neverSignedIn" | "inactive" | "noTasks" | "overloaded";
        count: number;
        names: string;
      }[]
    | null;
  allTeams: TeamRow[] | null;
  workload: PersonRow[] | null;
  routineByTeam:
    | { personId: string; label: string; done: number; total: number; missedYesterday: string[] }[]
    | null;
  topRisks: TaskRow[] | null;
};

/**
 * Home's heaviest, company-wide sections (Super Admin / Manager / Admin (Founder) /
 * HR Admin), loaded a moment after the page itself instead of blocking it — the same
 * company-wide queries used to all run inline on Home's own request (owner, 2026-11-25).
 */
export function DashboardSummarySection({
  accessLevel,
  isManagementSimple,
}: {
  accessLevel: AccessLevel;
  isManagementSimple: boolean;
}) {
  const tc = useTranslations("common");
  const d = useTranslations("dash");
  const th = useTranslations("home");
  const tr = useTranslations("routine");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/home/dashboard-summary")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not ok"))))
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) return null;
  if (!summary) {
    return (
      <div className="flex min-h-24 items-center justify-center rounded-2xl border border-line bg-surface text-muted">
        {tc("loading")}
      </div>
    );
  }

  const teamLabels = {
    team: d("allTeams"),
    hod: d("hod"),
    open: d("open"),
    overdue: d("overdue"),
    blocked: d("blocked"),
    doneWeek: d("doneWeek"),
    onTime: d("onTime"),
    noHod: d("noHod"),
  };
  const loadLabels = { open: d("open"), overdue: d("overdue"), doneWeek: d("doneWeek") };
  const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

  const isAdminOrSystem = accessLevel === "ADMIN" || accessLevel === "SYSTEM";
  const isSuperAdmin = accessLevel === "SUPER_ADMIN";

  return (
    <>
      {isAdminOrSystem && summary.peopleAccessGroups && (
        <Section
          title={d("peopleAccess")}
          action={
            <a href="/admin/people" className="text-sm font-semibold text-ink underline">
              {d("seeAll")}
            </a>
          }
        >
          <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
            {summary.peopleAccessGroups.map((g) => (
              <div key={g.label} className="bg-surface px-4 py-3">
                <p className="text-sm text-muted">{d(g.label)}</p>
                <p className="text-2xl font-bold tabular-nums">{g.count}</p>
                <p className="mt-1 line-clamp-3 text-sm">{g.names}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {isSuperAdmin && summary.ownerKpis && (
        <Section title={d("thisWeek")}>
          <ul className="grid grid-cols-2 gap-3 p-3 lg:grid-cols-4">
            <li>
              <Tile
                label={th("doneThisWeek")}
                value={summary.ownerKpis.doneThisWeek}
                sub={d("lastWeek", { value: summary.ownerKpis.doneLastWeek })}
                href="/tasks?view=all&show=finished"
                tone="green"
              />
            </li>
            <li>
              <Tile
                label={d("onTime")}
                value={pct(summary.ownerKpis.onTimeThisWeek)}
                sub={d("lastWeek", { value: pct(summary.ownerKpis.onTimeLastWeek) })}
                href="/tasks?view=all&show=finished"
              />
            </li>
            <li>
              <Tile
                label={d("overdueNow")}
                value={summary.ownerKpis.overdue}
                href="/tasks?view=all&show=overdue"
                tone={summary.ownerKpis.overdue ? "red" : undefined}
              />
            </li>
            <li>
              <Tile
                label={d("blocked")}
                value={summary.ownerKpis.blocked}
                href="/tasks?view=all&show=blocked"
                tone={summary.ownerKpis.blocked ? "haldi" : undefined}
              />
            </li>
          </ul>
        </Section>
      )}

      {(isAdminOrSystem || isManagementSimple || isSuperAdmin) && summary.allTeams && (
        <Section title={d("allTeams")}>
          <TeamTable rows={summary.allTeams} labels={teamLabels} />
        </Section>
      )}

      {isManagementSimple && summary.workload && (
        <Section title={d("workload")}>
          <PeopleLoad rows={summary.workload} labels={loadLabels} />
        </Section>
      )}

      {isSuperAdmin && summary.routineByTeam && (
        <Section title={d("routineByTeam")}>
          <RoutineRows rows={summary.routineByTeam} emptyLabel={tr("teamEmpty")} t={tr} />
        </Section>
      )}

      {isSuperAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          <Section title={d("topRisks")}>
            {summary.topRisks && summary.topRisks.length > 0 ? (
              <ul className="flex flex-col gap-2 p-3">
                {summary.topRisks.map((task) => (
                  <li key={task.id}>
                    <TaskItem task={task} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-muted">{d("nothingUrgent")}</p>
            )}
          </Section>
          {summary.workload && (
            <Section title={d("workload")}>
              <PeopleLoad rows={summary.workload} labels={loadLabels} />
            </Section>
          )}
        </div>
      )}
    </>
  );
}

function RoutineRows({
  rows,
  emptyLabel,
  t,
}: {
  rows: {
    personId: string;
    label: string;
    done: number;
    total: number;
    missedYesterday: string[];
  }[];
  emptyLabel: string;
  t: ReturnType<typeof useTranslations>;
}) {
  const shown = rows.filter((r) => r.total > 0 || r.missedYesterday.length > 0);
  if (shown.length === 0) return <p className="px-4 py-4 text-muted">{emptyLabel}</p>;
  return (
    <ul className="divide-y divide-line">
      {shown.map((r) => {
        const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
        return (
          <li key={r.personId} className="flex flex-col gap-1.5 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{r.label}</span>
              <span className="text-sm text-muted tabular-nums">
                {t("doneOf", { done: r.done, total: r.total })}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-sunken"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={t("doneOf", { done: r.done, total: r.total })}
            >
              <div className="h-full rounded-full bg-green" style={{ width: `${pct}%` }} />
            </div>
            {r.missedYesterday.length > 0 && (
              <p className="text-sm text-red">
                {t("missedYesterday", { count: r.missedYesterday.length })}:{" "}
                <span className="text-text">{r.missedYesterday.join(", ")}</span>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
