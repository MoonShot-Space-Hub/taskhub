"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { AccessLevel } from "@/lib/permissions";
import { PeopleLoad, Section, TeamTable, type PersonRow, type TeamRow } from "./parts";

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
  topRiskTeams: TeamRow[] | null;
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
      <div className="glass flex min-h-24 items-center justify-center rounded-2xl border border-line text-muted">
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
    total: d("total"),
    todo: d("todo"),
    inProgress: d("inProgress"),
    doneTotal: d("doneTotal"),
    noProjectsYet: d("noProjectsYet"),
  };
  const loadLabels = { open: d("open"), overdue: d("overdue"), doneWeek: d("doneWeek") };

  const isAdminOrSystem = accessLevel === "ADMIN" || accessLevel === "SYSTEM";
  const isSuperAdmin = accessLevel === "SUPER_ADMIN";
  const isManager = accessLevel === "MANAGER";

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

      {/* The Super Admin keeps only "All teams" here now — no KPIs, routine or
          risk/workload. That account is a pure admin portal, not used day to
          day, so its Home carries no personal or team-management reading
          (owner, 2026-11-26: "top risk, work by person, routing today by
          team, remove that. Keep only all teams"). This used to be the one
          section Super Admin had that nobody else did; nobody gains it. */}

      {(isAdminOrSystem || isManagementSimple || isSuperAdmin) && summary.allTeams && (
        <Section title={d("allTeams")}>
          <TeamTable
            rows={summary.allTeams}
            labels={teamLabels}
            variant={isManager ? "manager" : "full"}
          />
        </Section>
      )}

      {/* Not for the Manager: a per-person workload list leads to one person's own
          tasks, which management should never drill into (owner, 2026-11-26 audit). */}
      {isManagementSimple && !isManager && summary.workload && (
        <Section title={d("workload")}>
          <PeopleLoad rows={summary.workload} labels={loadLabels} />
        </Section>
      )}
    </>
  );
}
