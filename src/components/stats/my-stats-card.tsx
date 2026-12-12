"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Section } from "@/components/dashboard/parts";
import { Select } from "@/components/ui/field";
import type { MyStatsCampaignSummary, StatsField } from "@/lib/stats";
import type { MyStatsRange } from "@/server/stats";

export type MyStatsCardTeam = {
  templateId: string;
  templateName: string;
  teamId: string;
  teamName: string;
  fields: StatsField[];
  submittedToday: boolean;
  campaigns: MyStatsCampaignSummary[];
};

const RANGES: MyStatsRange[] = ["today", "week", "month"];

function round(value: number | string): string {
  if (typeof value !== "number") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Employee/HOD Home: the person's own recent stats submissions (read-only — Submit
 * Stats itself happens from the team chat), with a Today/This week/This month filter. */
export function MyStatsCard({ teams, range }: { teams: MyStatsCardTeam[]; range: MyStatsRange }) {
  const t = useTranslations("stats");
  const router = useRouter();
  const searchParams = useSearchParams();

  if (teams.length === 0) return null;

  function goTo(nextRange: MyStatsRange) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("stats", nextRange);
    router.push(`/?${params.toString()}`);
  }

  return (
    <Section
      title={t("myStats")}
      action={
        <Select
          aria-label={t("range")}
          value={range}
          onChange={(e) => goTo(e.target.value as MyStatsRange)}
          className="min-h-9 w-auto text-sm"
        >
          {RANGES.map((r) => (
            <option key={r} value={r}>
              {t(`ranges.${r}`)}
            </option>
          ))}
        </Select>
      }
    >
      <div className="flex flex-col divide-y divide-line">
        {teams.map((team) => (
          <div key={team.templateId} className="flex flex-col gap-3 px-4 py-3">
            {/* One block per template (a team may have several): name it, and its team
                too when the person reports for more than one team. */}
            {teams.length > 1 && (
              <p className="font-semibold">
                {team.templateName}
                {new Set(teams.map((x) => x.teamId)).size > 1 && (
                  <span className="font-normal text-muted"> · {team.teamName}</span>
                )}
              </p>
            )}
            <p
              className={`text-sm font-medium ${team.submittedToday ? "text-green" : "text-haldi"}`}
            >
              {team.submittedToday ? t("submittedToday") : t("notSubmittedToday")}
            </p>
            {team.campaigns.length === 0 ? (
              <p className="text-sm text-muted">{t("noneInRange")}</p>
            ) : (
              team.campaigns.map((c) => (
                <div key={c.campaign || "_"} className="flex flex-col gap-1.5">
                  {c.campaign && <p className="text-xs font-semibold opacity-70">{c.campaign}</p>}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {team.fields.map(
                      (f) =>
                        c.totals[f.key] !== undefined && (
                          <div key={f.key} className="rounded-xl border border-line px-3 py-2">
                            <p className="truncate text-xs text-muted">{f.label}</p>
                            <p className="font-semibold">{round(c.totals[f.key]!)}</p>
                          </div>
                        ),
                    )}
                    {c.connectionRate !== null && (
                      <div className="rounded-xl border border-line px-3 py-2">
                        <p className="text-xs text-muted">{t("connectionRate")}</p>
                        <p className="font-semibold">{Math.round(c.connectionRate * 100)}%</p>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}
