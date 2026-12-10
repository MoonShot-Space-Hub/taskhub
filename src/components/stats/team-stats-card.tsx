"use client";

import { Download } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";
import { Section } from "@/components/dashboard/parts";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import type { MyStatsCampaignSummary, StatsField } from "@/lib/stats";
import type { MyStatsRange, TeamStats } from "@/server/stats";

export type TeamStatsCardEmployee = {
  employeeId: string;
  name: string;
  submittedToday: boolean;
  campaigns: MyStatsCampaignSummary[];
};

export type TeamStatsCardData = Omit<TeamStats, "employees"> & {
  employees: TeamStatsCardEmployee[];
};

const RANGES: MyStatsRange[] = ["today", "week", "month"];

function round(value: number | string): string {
  if (typeof value !== "number") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function FieldGrid({
  fields,
  campaign,
}: {
  fields: StatsField[];
  campaign: MyStatsCampaignSummary;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {fields.map(
        (f) =>
          campaign.totals[f.key] !== undefined && (
            <div key={f.key} className="rounded-xl border border-line px-3 py-2">
              <p className="truncate text-xs text-muted">{f.label}</p>
              <p className="font-semibold">{round(campaign.totals[f.key]!)}</p>
            </div>
          ),
      )}
    </div>
  );
}

/**
 * HOD (or company-wide viewer) Home "Team Stats": the whole team's numbers
 * (Consolidated) or one row per team member (Individual), for Today / This week /
 * This month, with an Excel download. Read-only, same as "My Stats" — Submit Stats
 * itself only ever happens from the team chat.
 */
export function TeamStatsCard({
  data,
  range,
  teamId,
  teamChoices,
}: {
  data: TeamStatsCardData | null;
  range: MyStatsRange;
  /** The currently-picked team — kept even when `data` is null (that team has no
   * reporting template yet) so the picker still works and the viewer can switch to
   * one that does. */
  teamId: string;
  teamChoices: { id: string; name: string }[];
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [view, setView] = useState<"consolidated" | "individual">("consolidated");

  if (teamChoices.length === 0) return null;

  function goTo(next: { team?: string; range?: MyStatsRange }) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("team", next.team ?? teamId);
    params.set("teamRange", next.range ?? range);
    router.push(`/?${params.toString()}`);
  }

  return (
    <Section
      title={t("teamStats")}
      style={{ "--glass-bg": "var(--home-teamstats-bg)" } as CSSProperties}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {teamChoices.length > 1 && (
            <Select
              aria-label={t("team")}
              value={teamId}
              onChange={(e) => goTo({ team: e.target.value })}
              className="min-h-9 w-auto text-sm"
            >
              {teamChoices.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            aria-label={t("range")}
            value={range}
            onChange={(e) => goTo({ range: e.target.value as MyStatsRange })}
            className="min-h-9 w-auto text-sm"
          >
            {RANGES.map((r) => (
              <option key={r} value={r}>
                {t(`ranges.${r}`)}
              </option>
            ))}
          </Select>
          {data && (
            <Button variant="secondary" size="sm" asChild>
              <a href={`/api/stats/team/export?team=${teamId}&range=${range}`}>
                <Download className="size-4" aria-hidden /> {t("downloadExcel")}
              </a>
            </Button>
          )}
        </div>
      }
    >
      {!data ? (
        <p className="px-4 py-3 text-sm text-muted">{t("noTemplateForTeam")}</p>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="flex gap-2">
            <Button
              type="button"
              variant={view === "consolidated" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setView("consolidated")}
            >
              {t("consolidated")}
            </Button>
            <Button
              type="button"
              variant={view === "individual" ? "primary" : "secondary"}
              size="sm"
              onClick={() => setView("individual")}
            >
              {t("individual")}
            </Button>
          </div>

          {view === "consolidated" &&
            (data.consolidated.length === 0 ? (
              <p className="text-sm text-muted">{t("noneInRange")}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {data.consolidated.map((c) => (
                  <div key={c.campaign || "_"} className="flex flex-col gap-1.5">
                    {c.campaign && <p className="text-xs font-semibold opacity-70">{c.campaign}</p>}
                    <FieldGrid fields={data.fields} campaign={c} />
                    {c.connectionRate !== null && (
                      <p className="text-sm text-muted">
                        {t("connectionRate")}: {Math.round(c.connectionRate * 100)}%
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ))}

          {view === "individual" &&
            (data.campaigns.length === 0 ? [""] : data.campaigns).map((campaign) => (
              <div key={campaign || "_"} className="overflow-x-auto">
                {campaign && <p className="mb-1 text-xs font-semibold opacity-70">{campaign}</p>}
                <table className="w-full min-w-[480px] text-left">
                  <thead className="text-sm text-muted">
                    <tr className="border-b border-line">
                      <th className="px-2 py-2 font-medium">{t("employee")}</th>
                      <th className="px-2 py-2 font-medium">{t("todayStatus")}</th>
                      {data.fields.map((f) => (
                        <th key={f.key} className="px-2 py-2 text-right font-medium">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.employees.map((emp) => {
                      const row = emp.campaigns.find((c) => c.campaign === campaign);
                      return (
                        <tr key={emp.employeeId}>
                          <td className="px-2 py-2.5 font-semibold">{emp.name}</td>
                          <td
                            className={`px-2 py-2.5 text-sm ${emp.submittedToday ? "text-green" : "text-haldi"}`}
                          >
                            {emp.submittedToday ? t("submittedToday") : t("notSubmittedToday")}
                          </td>
                          {data.fields.map((f) => (
                            <td key={f.key} className="px-2 py-2.5 text-right">
                              {row?.totals[f.key] !== undefined ? round(row.totals[f.key]!) : "—"}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
        </div>
      )}
    </Section>
  );
}
