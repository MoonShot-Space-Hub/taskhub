"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ui/field";
import { statsDayLabel } from "@/lib/stats-dates";
import type { MyStatsCampaignSummary, StatsField, StatsLeadSummary } from "@/lib/stats";
import type { MyStatsRange } from "@/server/stats";
import { StatsRow } from "./stats-row";

export type MyStatsCardTeam = {
  templateId: string;
  templateName: string;
  teamId: string;
  teamName: string;
  fields: StatsField[];
  submittedToday: boolean;
  campaigns: MyStatsCampaignSummary[];
  event: { startDate: string | null; endDate: string | null } | null;
  lead: StatsLeadSummary | null;
  leadsGivenBy?: string | null;
};

const RANGES: MyStatsRange[] = ["today", "week", "month"];

function round(value: number | string): string {
  if (typeof value !== "number") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`);
const num = (x: number | null) => (x === null ? "—" : String(x));

/** Employee/HOD Home: the person's own recent stats submissions (read-only — Submit
 * Stats itself happens from the team chat), with a Today/This week/This month filter.
 * For an event they call for, the leads given to them and how far they've got
 * (owner, 2026-12-12). One full-width row that opens and closes. */
export function MyStatsCard({
  teams,
  range,
  basePath = "/",
  defaultOpen = false,
}: {
  teams: MyStatsCardTeam[];
  range: MyStatsRange;
  /** Where the range filter leads (the demo page keeps its own). */
  basePath?: string;
  defaultOpen?: boolean;
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  const searchParams = useSearchParams();

  if (teams.length === 0) return null;

  function goTo(nextRange: MyStatsRange) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("stats", nextRange);
    router.push(`${basePath}?${params.toString()}`);
  }

  // The closed row still says the one thing that matters most right now.
  const withLeads = teams.find((x) => x.lead);
  const notSent = teams.filter((x) => !x.submittedToday);
  const summary = withLeads?.lead
    ? t("myLeadsSummary", {
        name: withLeads.templateName,
        leads: withLeads.lead.leads,
        pending: num(withLeads.lead.pending),
      })
    : notSent.length > 0
      ? t("notSentSummary", { names: notSent.map((x) => x.templateName).join(", ") })
      : t("allSentSummary");

  return (
    <StatsRow
      title={t("myStats")}
      summary={summary}
      defaultOpen={defaultOpen || searchParams.has("stats")}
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
            {/* One block per template (a team may have several): name it, its event
                dates, and its team too when the person reports for more than one team. */}
            {(teams.length > 1 || team.event) && (
              <p className="font-semibold">
                {team.templateName}
                {team.event && (
                  <span className="font-normal text-muted">
                    {" "}
                    · {team.event.startDate ? statsDayLabel(team.event.startDate) : "…"} –{" "}
                    {team.event.endDate ? statsDayLabel(team.event.endDate) : "…"}
                  </span>
                )}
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

            {team.lead && (
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-semibold opacity-70">
                  {t("myLeadsTitle")}
                  {team.leadsGivenBy && (
                    <span className="font-normal">
                      {" "}
                      · {t("leadsGivenBy", { name: team.leadsGivenBy })}
                    </span>
                  )}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {(
                    [
                      [t("myLeads"), String(team.lead.leads)],
                      [t("callsMade"), num(team.lead.called)],
                      [t("callsPending"), num(team.lead.pending)],
                      [t("converted"), num(team.lead.converted)],
                      [t("conversion"), pct(team.lead.conversion)],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-line bg-sunken px-3 py-2">
                      <p className="truncate text-xs text-muted">{label}</p>
                      <p className="font-semibold">{value}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {team.campaigns.length === 0 ? (
              <p className="text-sm text-muted">{t("noneInRange")}</p>
            ) : (
              team.campaigns.map((c) => (
                <div key={c.campaign || "_"} className="flex flex-col gap-1.5">
                  {c.campaign && <p className="text-xs font-semibold opacity-70">{c.campaign}</p>}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
    </StatsRow>
  );
}
