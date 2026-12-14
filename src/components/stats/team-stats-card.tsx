"use client";

import { ClipboardCheck, Download } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";
import { istDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { statsDayLabel } from "@/lib/stats";
import type { MyStatsCampaignSummary, StatsField, StatsLeadSummary } from "@/lib/stats";
import type { MyStatsRange, TeamStats } from "@/server/stats";
import { StatsRow } from "./stats-row";

export type TeamStatsCardEmployee = {
  employeeId: string;
  name: string;
  submittedToday: boolean;
  onLeaveToday: boolean;
  leaveDays: number;
  campaigns: MyStatsCampaignSummary[];
  lead: StatsLeadSummary | null;
};

export type TeamStatsCardData = Omit<TeamStats, "employees"> & {
  employees: TeamStatsCardEmployee[];
};

const RANGES: MyStatsRange[] = ["today", "week", "month", "custom"];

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

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`);
const num = (x: number | null) => (x === null ? "—" : String(x));

/** Leads given, calls made / pending and conversion — like Sagar's call report. */
function LeadTiles({ lead }: { lead: StatsLeadSummary }) {
  const t = useTranslations("stats");
  const tiles: [string, string][] = [
    [t("totalLeads"), String(lead.leads)],
    [t("callsMade"), num(lead.called)],
    [t("callsPending"), num(lead.pending)],
    [t("converted"), num(lead.converted)],
    [t("conversion"), pct(lead.conversion)],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {tiles.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-line bg-sunken px-3 py-2">
          <p className="truncate text-xs text-muted">{label}</p>
          <p className="font-semibold">{value}</p>
        </div>
      ))}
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
  from,
  to,
  personId,
  teamId,
  teamChoices,
  roster,
  basePath = "/",
  defaultOpen = false,
}: {
  /** Where the filters lead (the demo page keeps its own). */
  basePath?: string;
  defaultOpen?: boolean;
  data: TeamStatsCardData | null;
  range: MyStatsRange;
  /** The custom range's own two dates (owner, 2026-12-11) — only meaningful (and
   * only ever sent) when `range` is "custom". */
  from?: string;
  to?: string;
  /** Narrowed to one person (owner, 2026-12-11: "select any person from selected
   * team") — null means "the whole team", same as before this feature. */
  personId?: string | null;
  /** The currently-picked team — kept even when `data` is null (that team has no
   * reporting template yet) so the picker still works and the viewer can switch to
   * one that does. */
  teamId: string;
  teamChoices: { id: string; name: string }[];
  /** The team's own active roster, for the person picker — every member, not just
   * the ones who already submitted something in this range. */
  roster: { id: string; name: string }[];
}) {
  const t = useTranslations("stats");
  const router = useRouter();
  const searchParams = useSearchParams();
  // Individual (one row per person) first (owner, 2026-12-12).
  const [view, setView] = useState<"consolidated" | "individual">("individual");
  const today = istDate();

  if (teamChoices.length === 0) return null;

  function goTo(next: {
    team?: string;
    template?: string | null;
    range?: MyStatsRange;
    from?: string;
    to?: string;
    person?: string | null;
  }) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("team", next.team ?? teamId);
    // A different team has its own templates: start from its first one again.
    const nextTemplate =
      next.template !== undefined ? next.template : next.team ? null : (data?.templateId ?? null);
    if (nextTemplate) params.set("teamTemplate", nextTemplate);
    else params.delete("teamTemplate");
    const nextRange = next.range ?? range;
    params.set("teamRange", nextRange);
    if (nextRange === "custom") {
      params.set("teamFrom", next.from ?? from ?? today);
      params.set("teamTo", next.to ?? to ?? today);
    } else {
      params.delete("teamFrom");
      params.delete("teamTo");
    }
    const nextPerson = next.person === undefined ? personId : next.person;
    if (nextPerson) params.set("teamPerson", nextPerson);
    else params.delete("teamPerson");
    router.push(`${basePath}?${params.toString()}`);
  }

  const templateName = data?.templates.find((x) => x.id === data.templateId)?.name ?? "";
  const teamName = teamChoices.find((x) => x.id === teamId)?.name ?? "";
  const summary = !data
    ? teamName
    : data.lead
      ? t("teamLeadsSummary", {
          team: teamName,
          name: templateName,
          leads: data.lead.leads,
          pending: data.lead.pending ?? "—",
        })
      : data.reviewer && data.waitingDates.length > 0
        ? `${teamName} · ${t("waitingApproval", { count: data.waitingDates.length })}`
        : `${teamName} · ${templateName}`;

  return (
    <StatsRow
      title={t("teamStats")}
      summary={summary}
      defaultOpen={
        defaultOpen ||
        ["team", "teamRange", "teamTemplate", "teamPerson"].some((k) => searchParams.has(k))
      }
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
          {data && data.templates.length > 1 && (
            <Select
              aria-label={t("statsFor")}
              value={data.templateId}
              onChange={(e) => goTo({ template: e.target.value })}
              className="min-h-9 w-auto text-sm"
            >
              {data.templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.archived ? ` (${t("archived")})` : ""}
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
            {(data?.event ? [...RANGES, "event" as const] : RANGES).map((r) => (
              <option key={r} value={r}>
                {t(`ranges.${r}`)}
              </option>
            ))}
          </Select>
          {range === "custom" && (
            <span className="flex items-center gap-1.5">
              <Input
                type="date"
                aria-label={t("from")}
                value={from ?? today}
                max={to ?? today}
                onChange={(e) => goTo({ range: "custom", from: e.target.value })}
                className="min-h-9 w-auto text-sm"
              />
              <span className="text-sm text-muted">{t("to")}</span>
              <Input
                type="date"
                aria-label={t("to")}
                value={to ?? today}
                min={from ?? undefined}
                max={today}
                onChange={(e) => goTo({ range: "custom", to: e.target.value })}
                className="min-h-9 w-auto text-sm"
              />
            </span>
          )}
          {roster.length > 1 && (
            <Select
              aria-label={t("person")}
              value={personId ?? ""}
              onChange={(e) => goTo({ person: e.target.value || null })}
              className="min-h-9 w-auto text-sm"
            >
              <option value="">{t("everyone")}</option>
              {roster.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          {data && (
            <Button variant="secondary" size="sm" asChild>
              <a
                href={`/api/stats/team/export?team=${teamId}&template=${data.templateId}&range=${range}${
                  range === "custom" ? `&from=${from ?? today}&to=${to ?? today}` : ""
                }${personId ? `&person=${personId}` : ""}`}
              >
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

          {data.event && (
            <p className="text-sm font-semibold">
              {t("eventRange", {
                name: data.templates.find((x) => x.id === data.templateId)?.name ?? "",
                from: data.event.startDate ? statsDayLabel(data.event.startDate) : "…",
                to: data.event.endDate ? statsDayLabel(data.event.endDate) : "…",
              })}
            </p>
          )}
          {data.reviewer && data.waitingDates.length > 0 && (
            <Link
              href={`/stats/review?team=${teamId}&template=${data.templateId}&date=${data.waitingDates[0]}`}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-haldi/40 bg-haldi/10 px-3 text-sm font-semibold text-haldi"
            >
              <ClipboardCheck className="size-4" aria-hidden />
              {t("waitingApproval", { count: data.waitingDates.length })} · {t("review")}
            </Link>
          )}
          {data.approvedOnly && <p className="text-xs text-muted">{t("approvedOnlyNote")}</p>}

          {view === "consolidated" && data.lead && <LeadTiles lead={data.lead} />}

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
                      {data.lead && (
                        <th className="px-2 py-2 text-right font-medium">{t("leads")}</th>
                      )}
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
                            className={`px-2 py-2.5 text-sm ${emp.onLeaveToday ? "text-muted" : emp.submittedToday ? "text-green" : "text-haldi"}`}
                          >
                            {emp.onLeaveToday
                              ? t("onLeave")
                              : emp.submittedToday
                                ? t("submittedToday")
                                : t("notSubmittedToday")}
                          </td>
                          {data.lead && (
                            <td className="px-2 py-2.5 text-right">{emp.lead?.leads ?? "—"}</td>
                          )}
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

          {view === "individual" && data.lead && (
            <div className="overflow-x-auto">
              <p className="mb-1 text-xs font-semibold opacity-70">{t("leads")}</p>
              <table className="w-full min-w-[560px] text-left">
                <thead className="text-sm text-muted">
                  <tr className="border-b border-line">
                    <th className="px-2 py-2 font-medium">{t("employee")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("leads")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("callsMade")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("callsPending")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("converted")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("conversion")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("leaveDays")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.employees
                    .filter((emp) => emp.lead && emp.lead.leads > 0)
                    .map((emp) => (
                      <tr key={emp.employeeId}>
                        <td className="px-2 py-2.5 font-semibold">{emp.name}</td>
                        <td className="px-2 py-2.5 text-right">{emp.lead!.leads}</td>
                        <td className="px-2 py-2.5 text-right">{num(emp.lead!.called)}</td>
                        <td className="px-2 py-2.5 text-right">{num(emp.lead!.pending)}</td>
                        <td className="px-2 py-2.5 text-right">{num(emp.lead!.converted)}</td>
                        <td className="px-2 py-2.5 text-right">{pct(emp.lead!.conversion)}</td>
                        <td className="px-2 py-2.5 text-right">{emp.leaveDays}</td>
                      </tr>
                    ))}
                  <tr className="font-semibold">
                    <td className="px-2 py-2.5">{t("total")}</td>
                    <td className="px-2 py-2.5 text-right">{data.lead.leads}</td>
                    <td className="px-2 py-2.5 text-right">{num(data.lead.called)}</td>
                    <td className="px-2 py-2.5 text-right">{num(data.lead.pending)}</td>
                    <td className="px-2 py-2.5 text-right">{num(data.lead.converted)}</td>
                    <td className="px-2 py-2.5 text-right">{pct(data.lead.conversion)}</td>
                    <td className="px-2 py-2.5 text-right">
                      {data.employees.reduce((sum, e) => sum + e.leaveDays, 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </StatsRow>
  );
}
