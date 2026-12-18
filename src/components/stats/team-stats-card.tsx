"use client";

import { MetricTable, type MetricSection } from "./metric-table";
import { ClipboardCheck, Download, FileSpreadsheet, FileText } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useRef, useState, type CSSProperties } from "react";
import { istDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { statsDayLabel } from "@/lib/stats-dates";
import {
  formatCalculated,
  type MyStatsCampaignSummary,
  type StatsField,
  type StatsLeadSummary,
} from "@/lib/stats";
import type { MyStatsRange, TeamStats } from "@/server/stats";
import { StatsReportButton } from "./stats-report";
import { StatsRow } from "./stats-row";

/**
 * "Download → PDF": prints exactly the stats shown on screen (the Consolidated or
 * Individual table) with a title line, through the browser's own print window, where
 * "Save as PDF" makes the file. No extra library, nothing sent to a server.
 */
function printAsPdf(content: HTMLElement | null, title: string) {
  if (!content) return;
  const copy = content.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll("[data-no-print], button, a[href^='/stats/review']")
    .forEach((n) => n.remove());
  // Pinned columns and side-scrolling boxes would cut the table off on paper.
  copy.querySelectorAll<HTMLElement>("*").forEach((n) => {
    n.style.position = n.style.position === "sticky" ? "static" : n.style.position;
    n.classList.remove("sticky", "overflow-x-auto", "overflow-auto");
  });
  const styles = [...document.querySelectorAll("style, link[rel='stylesheet']")]
    .map((n) => n.outerHTML)
    .join("");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) return frame.remove();
  const safeTitle = title.replace(/[<>&]/g, "");
  doc.open();
  doc.write(
    `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><title>${safeTitle}</title>${styles}
    <style>@page{margin:12mm}body{background:#fff!important;color:#111827;font-size:12px;padding:0}
    body::before,body::after{display:none!important}table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #d1d5db;padding:4px 6px}h1{font-size:16px;margin:0 0 10px}</style></head>
    <body><h1>${safeTitle}</h1>${copy.innerHTML}</body></html>`,
  );
  doc.close();
  const go = () => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1000);
  };
  // Wait for the app's stylesheets inside the print frame, then print.
  if (doc.readyState === "complete") setTimeout(go, 300);
  else win.addEventListener("load", () => setTimeout(go, 100));
}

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

/** A field's value as shown: money as ₹1,00,000 (Ads' Amount Spent), the rest as is. */
function shown(f: StatsField, value: number | string): string {
  return f.type === "money" && typeof value === "number"
    ? formatCalculated(value, "money")
    : round(value);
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
              <p className="font-semibold">{shown(f, campaign.totals[f.key]!)}</p>
            </div>
          ),
      )}
    </div>
  );
}

/** Rows for MetricTable: what was entered, then the worked-out results. */
function metricSections(
  fields: StatsField[],
  formulas: { key: string }[],
  t: (key: string) => string,
  valuesOf: (f: StatsField) => Record<string, string>,
): MetricSection[] {
  const isResult = (f: StatsField) => formulas.some((c) => c.key === f.key);
  const rows = (list: StatsField[]) =>
    list.map((f) => ({ key: f.key, label: f.label, values: valuesOf(f) }));
  return [
    { title: t("enteredGroup"), rows: rows(fields.filter((f) => !isResult(f))) },
    { title: t("resultsGroup"), rows: rows(fields.filter(isResult)) },
  ];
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
  /** The numbers shown below the pickers — what "Download → PDF" prints. */
  const contentRef = useRef<HTMLDivElement>(null);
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
              heading={t("pickLabels.department")}
              label={t("pickLabels.departmentShort")}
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
              heading={t("pickLabels.template")}
              label={t("pickLabels.templateShort")}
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
            heading={t("pickLabels.duration")}
            label={t("pickLabels.durationShort")}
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
              heading={t("pickLabels.person")}
              label={t("pickLabels.personShort")}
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
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="secondary" size="sm">
                  <Download className="size-4" aria-hidden /> {t("download")}
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 min-w-44 rounded-xl border border-line bg-surface p-1 shadow-lg"
                >
                  <DropdownMenu.Item asChild>
                    <a
                      href={`/api/stats/team/export?team=${teamId}&template=${data.templateId}&range=${range}${
                        range === "custom" ? `&from=${from ?? today}&to=${to ?? today}` : ""
                      }${personId ? `&person=${personId}` : ""}`}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold outline-none data-[highlighted]:bg-sunken"
                    >
                      <FileSpreadsheet className="size-4 text-green" aria-hidden />
                      {t("downloadAsExcel")}
                    </a>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={() =>
                      printAsPdf(
                        contentRef.current,
                        t("pdfFor", {
                          team: teamName,
                          template: templateName,
                          range:
                            range === "custom"
                              ? `${statsDayLabel(from ?? today)} – ${statsDayLabel(to ?? today)}`
                              : t(`ranges.${range}`),
                        }),
                      )
                    }
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold outline-none data-[highlighted]:bg-sunken"
                  >
                    <FileText className="size-4 text-red" aria-hidden />
                    {t("downloadAsPdf")}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </div>
      }
    >
      {!data ? (
        <p className="px-4 py-3 text-sm text-muted">{t("noTemplateForTeam")}</p>
      ) : (
        <div ref={contentRef} className="flex flex-col gap-3 px-4 py-3">
          <div data-no-print className="flex flex-wrap gap-2">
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
            <StatsReportButton
              teamId={teamId}
              templateId={data.templateId}
              templateName={templateName}
            />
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

          {/* A template with worked-out numbers (Ads campaigns): one clean table —
              rows are the numbers, columns the campaign parts or people (owner,
              2026-12-18: "structured, not cluttered"). */}
          {data.formulas.length > 0 &&
            (data.consolidated.length === 0 ? (
              <p className="text-sm text-muted">{t("noneInRange")}</p>
            ) : view === "consolidated" ? (
              <MetricTable
                corner=""
                columns={data.consolidated.map((c) => ({
                  key: c.campaign || "_",
                  label: c.campaign || t("total"),
                  total: !c.campaign,
                }))}
                sections={metricSections(data.fields, data.formulas, t, (f) =>
                  Object.fromEntries(
                    data.consolidated.map((c) => [
                      c.campaign || "_",
                      c.totals[f.key] !== undefined ? shown(f, c.totals[f.key]!) : "—",
                    ]),
                  ),
                )}
              />
            ) : (
              (data.campaigns.length === 0 ? [""] : data.campaigns).map((campaign) => {
                const totals = data.consolidated.find((c) => c.campaign === campaign)?.totals;
                const people = data.employees.filter((e) =>
                  e.campaigns.some((c) => c.campaign === campaign),
                );
                return (
                  <div key={campaign || "_"} className="flex flex-col gap-1">
                    {campaign && <p className="text-xs font-semibold opacity-70">{campaign}</p>}
                    <MetricTable
                      corner=""
                      columns={[
                        ...people.map((e) => ({ key: e.employeeId, label: e.name })),
                        { key: "_total", label: t("total"), total: true },
                      ]}
                      sections={metricSections(data.fields, data.formulas, t, (f) => ({
                        ...Object.fromEntries(
                          people.map((e) => {
                            const v = e.campaigns.find((c) => c.campaign === campaign)?.totals[
                              f.key
                            ];
                            return [e.employeeId, v !== undefined ? shown(f, v) : "—"];
                          }),
                        ),
                        _total: totals?.[f.key] !== undefined ? shown(f, totals[f.key]!) : "—",
                      }))}
                    />
                  </div>
                );
              })
            ))}

          {data.formulas.length === 0 &&
            view === "consolidated" &&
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

          {data.formulas.length === 0 &&
            view === "individual" &&
            (data.campaigns.length === 0 ? [""] : data.campaigns).map((campaign, index) => {
              // Leads columns (whole event) sit in the same table as the day's numbers, so
              // each person is one row — shown with the first campaign only.
              const lead = index === 0 ? data.lead : null;
              const totals = data.consolidated.find((c) => c.campaign === campaign)?.totals;
              const th = "px-3 py-2 text-right font-medium whitespace-nowrap";
              const td = "px-3 py-2.5 text-right tabular-nums";
              const edge = "border-l border-line";
              return (
                <div key={campaign || "_"} className="flex flex-col gap-1">
                  {campaign && <p className="text-xs font-semibold opacity-70">{campaign}</p>}
                  <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead className="bg-sunken text-muted">
                        {lead && (
                          <tr className="border-b border-line text-xs tracking-wide uppercase">
                            <th className="sticky left-0 z-10 bg-sunken px-3 pt-2 pb-1" />
                            <th className="px-3 pt-2 pb-1" />
                            <th
                              colSpan={5}
                              className={`px-3 pt-2 pb-1 text-center font-semibold ${edge}`}
                            >
                              {t("leadsGroup")}
                            </th>
                            {data.fields.length > 0 && (
                              <th
                                colSpan={data.fields.length}
                                className={`px-3 pt-2 pb-1 text-center font-semibold ${edge}`}
                              >
                                {t(`ranges.${range}`)}
                              </th>
                            )}
                            <th className={`px-3 pt-2 pb-1 ${edge}`} />
                          </tr>
                        )}
                        <tr className="border-b border-line">
                          <th className="sticky left-0 z-10 bg-sunken px-3 py-2 font-medium">
                            {t("employee")}
                          </th>
                          <th className="px-3 py-2 font-medium">{t("todayStatus")}</th>
                          {lead && (
                            <>
                              <th className={`${th} ${edge}`}>{t("leads")}</th>
                              <th className={th}>{t("callsMade")}</th>
                              <th className={th}>{t("callsPending")}</th>
                              <th className={th}>{t("converted")}</th>
                              <th className={th}>{t("conversion")}</th>
                            </>
                          )}
                          {data.fields.map((f, i) => (
                            <th key={f.key} className={`${th} ${lead && i === 0 ? edge : ""}`}>
                              {f.label}
                            </th>
                          ))}
                          {lead && <th className={`${th} ${edge}`}>{t("leaveDays")}</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {data.employees.map((emp) => {
                          const row = emp.campaigns.find((c) => c.campaign === campaign);
                          const l = emp.lead && emp.lead.leads > 0 ? emp.lead : null;
                          return (
                            <tr key={emp.employeeId}>
                              <td className="sticky left-0 z-10 bg-surface px-3 py-2.5 font-semibold whitespace-nowrap">
                                {emp.name}
                              </td>
                              <td
                                className={`px-3 py-2.5 whitespace-nowrap ${emp.onLeaveToday ? "text-muted" : emp.submittedToday ? "text-green" : "text-haldi"}`}
                              >
                                {emp.onLeaveToday
                                  ? t("onLeave")
                                  : emp.submittedToday
                                    ? t("submittedToday")
                                    : t("notSubmittedToday")}
                              </td>
                              {lead && (
                                <>
                                  <td className={`${td} ${edge}`}>{l ? l.leads : "—"}</td>
                                  <td className={td}>{l ? num(l.called) : "—"}</td>
                                  <td className={td}>{l ? num(l.pending) : "—"}</td>
                                  <td className={td}>{l ? num(l.converted) : "—"}</td>
                                  <td className={td}>{l ? pct(l.conversion) : "—"}</td>
                                </>
                              )}
                              {data.fields.map((f, i) => (
                                <td key={f.key} className={`${td} ${lead && i === 0 ? edge : ""}`}>
                                  {row?.totals[f.key] !== undefined
                                    ? shown(f, row.totals[f.key]!)
                                    : "—"}
                                </td>
                              ))}
                              {lead && <td className={`${td} ${edge}`}>{emp.leaveDays}</td>}
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="border-t-2 border-line bg-sunken font-semibold">
                        <tr>
                          <td className="sticky left-0 z-10 bg-sunken px-3 py-2.5">{t("total")}</td>
                          <td className="px-3 py-2.5" />
                          {lead && (
                            <>
                              <td className={`${td} ${edge}`}>{lead.leads}</td>
                              <td className={td}>{num(lead.called)}</td>
                              <td className={td}>{num(lead.pending)}</td>
                              <td className={td}>{num(lead.converted)}</td>
                              <td className={td}>{pct(lead.conversion)}</td>
                            </>
                          )}
                          {data.fields.map((f, i) => (
                            <td key={f.key} className={`${td} ${lead && i === 0 ? edge : ""}`}>
                              {totals?.[f.key] !== undefined ? shown(f, totals[f.key]!) : "—"}
                            </td>
                          ))}
                          {lead && (
                            <td className={`${td} ${edge}`}>
                              {data.employees.reduce((sum, e) => sum + e.leaveDays, 0)}
                            </td>
                          )}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </StatsRow>
  );
}
