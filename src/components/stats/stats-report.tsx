"use client";

import { Download, FileBarChart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CenterPopup } from "@/components/ui/center-popup";
import { statsDayLabel } from "@/lib/stats-dates";
import {
  mergeEntryAnswers,
  rolledUpFormulaValues,
  formatCalculated,
  type MyStatsCampaignSummary,
  type StatsField,
  type StatsTemplateStatus,
} from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { StatsReport } from "@/server/stats";
import { MetricTable, type MetricColumn, type MetricSection } from "./metric-table";
import { StatsEntries } from "./stats-entries";

function round(value: number | string | undefined): string {
  if (value === undefined) return "—";
  if (typeof value !== "number") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
const num = (x: number | null | undefined) => (x === null || x === undefined ? "—" : String(x));

const STATUS_STYLE: Record<StatsTemplateStatus, string> = {
  upcoming: "border-line bg-sunken text-muted",
  running: "border-green/40 bg-green/10 text-green",
  ended: "border-line bg-sunken text-text",
};

/** "Running" / "Ended" / "Not started" — a word, never colour alone. */
export function StatsStatusChip({ status }: { status: StatsTemplateStatus }) {
  const t = useTranslations("stats");
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        STATUS_STYLE[status],
      )}
    >
      {t(`templateStatus.${status}`)}
    </span>
  );
}

/** "10 Dec 10:00 – 20 Dec 18:30", or the days counted when it has no dates. */
function windowLabel(report: StatsReport): string {
  const { startDate, endDate, startTime, endTime } = report.meta;
  const start = startDate ? `${statsDayLabel(startDate)}${startTime ? ` ${startTime}` : ""}` : null;
  const end = endDate ? `${statsDayLabel(endDate)}${endTime ? ` ${endTime}` : ""}` : null;
  if (start || end) return `${start ?? "…"} – ${end ?? "…"}`;
  return `${statsDayLabel(report.from)} – ${statsDayLabel(report.to)}`;
}

type ReportRow = StatsReport["employees"][number];

/** A field's total over several campaigns (numbers add up; one campaign is usual). */
function sumOf(list: MyStatsCampaignSummary[], key: string): number | string | undefined {
  const values = list.map((c) => c.totals[key]).filter((v) => v !== undefined);
  if (values.length === 0) return undefined;
  return values.every((v) => typeof v === "number")
    ? (values as number[]).reduce((a, b) => a + b, 0)
    : values[values.length - 1];
}

/** Minutes → "h:mm", like the sheet's Calling Hours. */
function hours(value: number | string | undefined): string {
  if (typeof value !== "number") return value ?? "—";
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const isConnectedField = (f: StatsField) =>
  /^(not )?connected$/i.test(f.label.trim()) || f.key === "connected" || f.key === "not_connected";

/** A % with 2 decimals, like the sheet's TEXT(…, "0.00%"). */
const pct2 = (part: number, whole: number) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(2)}%` : "—";

/** One labelled number in a box — the report's building block. */
function NumberBox({
  label,
  value,
  note,
  strong = false,
}: {
  label: string;
  value: string;
  note?: string;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5 rounded-xl border px-3 py-2",
        strong ? "border-ink/20 bg-ink/5" : "border-line bg-surface",
      )}
    >
      <span className="text-xs text-muted">{label}</span>
      <span className={cn("font-semibold tabular-nums", strong ? "text-xl" : "text-base")}>
        {value}
      </span>
      {note && <span className="text-xs text-muted">{note}</span>}
    </div>
  );
}

/** "Called 130 of 221" with a bar — how far through their leads someone is. */
function CalledBar({ called, leads }: { called: number | null; leads: number }) {
  const t = useTranslations("stats");
  if (called === null || leads <= 0) return null;
  const share = Math.min(1, called / leads);
  return (
    <div className="flex flex-col gap-1">
      <div className="h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <div className="h-full rounded-full bg-ink" style={{ width: `${share * 100}%` }} />
      </div>
      <p className="text-xs text-muted">
        {t("calledOf", { called, leads, pct: pct2(called, leads) })}
      </p>
    </div>
  );
}

/**
 * One stats template's full report (owner, 2026-12-16), from Sales' own Excel "Call
 * Report" (TIM 2.7) but in plain words and without sideways scrolling:
 * **Summary** = the big numbers (leads given, calls made, still to call, paid, paid out
 * of leads), each call result with its share ("% of leads" — Connected / Not connected
 * as "% of calls"), and one short line per caller.
 * **Detailed** = the team total, then one card per caller with every number. The
 * sheet's formulas: Still to call = leads − calls made; Paid out of leads = paid ÷ leads.
 * Used by Home's "Generate report" pop-up and by Template history.
 */
export function StatsReportView({ report, teamId }: { report: StatsReport; teamId: string }) {
  const t = useTranslations("stats");
  const [view, setView] = useState<"summary" | "detailed">("summary");
  const lead = report.lead;
  const { callsField, convertedField } = report.leadFields;
  const numberFields = report.fields.filter((f) => f.type !== "text" && f.type !== "choice");
  const durationFields = numberFields.filter((f) => f.type === "duration");
  // With leads, the calls-made field is shown once, as "Calls made".
  const resultFields = numberFields.filter(
    (f) => f.type !== "duration" && !(lead && f.key === callsField),
  );
  const calls = numberFields.find((f) => f.key === callsField);
  const converted = numberFields.find((f) => f.key === convertedField);
  const sent = report.employees.filter((e) => e.daysSent > 0).length;
  const teamValue = (key: string) => sumOf(report.consolidated, key);
  const personValue = (e: ReportRow, key: string) => sumOf(e.campaigns, key);
  const personLead = (e: ReportRow) => (e.lead && e.lead.leads > 0 ? e.lead : null);
  const timeLabel = (f: StatsField) =>
    durationFields.length === 1 ? t("timeOnCalls") : f.label.replace(/\s*\(minutes?\)/i, "");
  const callsTotal = calls ? teamValue(calls.key) : undefined;

  // A template with formula columns (the Ads campaign sheet: CPL, CAC, ROAS, PNL…) gets
  // its own report: every typed-in total, every worked-out column, campaign by campaign
  // and person by person, then each entry with the photos sent with it (owner,
  // 2026-12-18). Sales' templates have none and keep the report above as it was.
  const workedOut = report.formulas.length > 0;
  const inputFields = report.fields.filter(
    (f) =>
      (f.type === "number" || f.type === "money") && !report.formulas.some((c) => c.key === f.key),
  );
  const shown = (f: StatsField, v: number | undefined) =>
    f.type === "money" ? formatCalculated(v ?? 0, "money") : round(v ?? 0);
  /** Every typed-in total and worked-out number for a set of campaign summaries, as text. */
  const workedValues = (list: MyStatsCampaignSummary[]): Record<string, string> => {
    const totals: Record<string, number> = {};
    for (const f of inputFields) {
      const v = sumOf(list, f.key);
      if (typeof v === "number") totals[f.key] = v;
    }
    const answers = rolledUpFormulaValues(
      report.formulas,
      totals,
      mergeEntryAnswers(list.map((x) => x.entryAnswers)),
    );
    const out: Record<string, string> = {};
    for (const f of inputFields) out[f.key] = shown(f, totals[f.key]);
    for (const c of report.formulas) {
      const v = answers[c.key];
      out[c.key] = v === null || v === undefined ? "—" : formatCalculated(v, c.format);
    }
    return out;
  };
  /** One table: a column per campaign part or person, the whole team last. */
  const workedTable = (cols: { key: string; label: string; list: MyStatsCampaignSummary[] }[]) => {
    const columns: MetricColumn[] = [
      ...cols.map((c) => ({ key: c.key, label: c.label })),
      { key: "_total", label: t("wholeTeamTotal"), total: true },
    ];
    const values: Record<string, Record<string, string>> = {
      ...Object.fromEntries(cols.map((c) => [c.key, workedValues(c.list)])),
      _total: workedValues(report.consolidated),
    };
    const rowsOf = (list: { key: string; label: string }[]) =>
      list.map((f) => ({
        key: f.key,
        label: f.label,
        values: Object.fromEntries(columns.map((c) => [c.key, values[c.key]?.[f.key] ?? "—"])),
      }));
    const sections: MetricSection[] = [
      { title: t("enteredGroup"), rows: rowsOf(inputFields) },
      { title: t("resultsGroup"), rows: rowsOf(report.formulas) },
    ];
    return <MetricTable corner="" columns={columns} sections={sections} />;
  };
  const campaignRows = report.consolidated.filter((c) => c.campaign !== "");
  const photoCount = report.entries.reduce((n, e) => n + e.photos.length, 0);
  const names = Object.fromEntries(report.employees.map((e) => [e.employeeId, e.name]));

  /** A call result's share: of all leads, or (Connected / Not connected, or no leads) of
   * the calls made. */
  const shareOf = (f: StatsField, value: number | string | undefined): string | undefined => {
    if (typeof value !== "number") return undefined;
    if (lead && !isConnectedField(f)) return t("shareOfLeads", { pct: pct2(value, lead.leads) });
    if (typeof callsTotal === "number" && f.key !== callsField) {
      return t("shareOfCalls", { pct: pct2(value, callsTotal) });
    }
    return undefined;
  };

  /** Every number for one person (or the whole team) as boxes — the Detailed view. */
  const detailBoxes = (
    l: typeof lead,
    valueOf: (key: string) => number | string | undefined,
    daysSent: number,
    leaveDays: number,
  ) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {l && (
        <>
          <NumberBox label={t("leadsGiven")} value={String(l.leads)} />
          <NumberBox label={t("callsMadePlain")} value={num(l.called)} />
          <NumberBox label={t("stillToCall")} value={num(l.pending)} />
        </>
      )}
      {resultFields.map((f) => (
        <NumberBox key={f.key} label={f.label} value={round(valueOf(f.key) ?? 0)} />
      ))}
      {l && (
        <NumberBox
          label={t("paidOutOfLeads")}
          value={l.converted === null ? "—" : pct2(l.converted, l.leads)}
        />
      )}
      {durationFields.map((f) => (
        <NumberBox key={f.key} label={timeLabel(f)} value={hours(valueOf(f.key))} />
      ))}
      <NumberBox label={t("daysReported")} value={String(daysSent)} />
      <NumberBox label={t("leaveDaysPlain")} value={String(leaveDays)} />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <StatsStatusChip status={report.meta.status} />
        <span className="font-medium">{windowLabel(report)}</span>
        <span className="text-muted">· {t(`frequencies.${report.meta.frequency}`)}</span>
        <span className="text-muted">
          ·{" "}
          {report.meta.callerCount > 0
            ? t("reportCallers", { count: report.meta.callerCount })
            : t("reportWholeTeam")}
        </span>
      </div>
      {report.approvedOnly && <p className="text-sm text-muted">{t("reportApprovedOnly")}</p>}

      <div className="flex gap-2" role="tablist" aria-label={t("reportView")}>
        {(["summary", "detailed"] as const).map((v) => (
          <Button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            variant={view === v ? "primary" : "secondary"}
            size="sm"
            onClick={() => setView(v)}
          >
            {t(v === "detailed" ? "reportDetailed" : "reportSummary")}
          </Button>
        ))}
      </div>

      {workedOut ? (
        view === "summary" ? (
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">{t("campaignResults")}</h3>
              {workedTable(
                campaignRows.length > 1
                  ? campaignRows.map((c) => ({ key: c.campaign, label: c.campaign, list: [c] }))
                  : [],
              )}
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">{t("eachPerson")}</h3>
              <table className="w-full table-fixed overflow-hidden rounded-xl border border-line bg-surface text-sm">
                <thead className="bg-sunken text-xs text-muted">
                  <tr>
                    <th className="w-[46%] px-2 py-2 text-left font-semibold">{t("colPerson")}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("daysReported")}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("colEntries")}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("colPhotos")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.employees.map((e) => {
                    const mine = report.entries.filter((x) => x.employeeId === e.employeeId);
                    return (
                      <tr key={e.employeeId} className="border-t border-line">
                        <td className="px-2 py-2 font-medium break-words">{e.name}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{e.daysSent}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{mine.length}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {mine.reduce((n, x) => n + x.photos.length, 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-line bg-sunken font-semibold">
                  <tr>
                    <td className="px-2 py-2">{t("total")}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{report.daysReported}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{report.entries.length}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{photoCount}</td>
                  </tr>
                </tfoot>
              </table>
            </section>
          </div>
        ) : (
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">{t("eachPerson")}</h3>
            {workedTable(
              report.employees
                .filter((e) => e.daysSent > 0)
                .map((e) => ({ key: e.employeeId, label: e.name, list: e.campaigns })),
            )}
          </section>
        )
      ) : view === "summary" ? (
        <div className="flex flex-col gap-5">
          {/* The big numbers. */}
          <section className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {lead && <NumberBox strong label={t("leadsGiven")} value={String(lead.leads)} />}
              {lead ? (
                <NumberBox
                  strong
                  label={t("callsMadePlain")}
                  value={num(lead.called)}
                  note={
                    lead.called === null
                      ? undefined
                      : t("shareOfLeads", { pct: pct2(lead.called, lead.leads) })
                  }
                />
              ) : (
                calls && <NumberBox strong label={calls.label} value={round(callsTotal ?? 0)} />
              )}
              {lead && (
                <NumberBox
                  strong
                  label={t("stillToCall")}
                  value={num(lead.pending)}
                  note={
                    lead.pending === null
                      ? undefined
                      : t("shareOfLeads", { pct: pct2(lead.pending, lead.leads) })
                  }
                />
              )}
              {converted && (
                <NumberBox
                  strong
                  label={converted.label}
                  value={round(teamValue(converted.key) ?? 0)}
                />
              )}
              {lead && (
                <NumberBox
                  strong
                  label={t("paidOutOfLeads")}
                  value={lead.converted === null ? "—" : pct2(lead.converted, lead.leads)}
                />
              )}
            </div>
            {lead && <CalledBar called={lead.called} leads={lead.leads} />}
          </section>

          {/* Each call result and its share. */}
          {resultFields.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">{t("callResults")}</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {resultFields
                  .filter((f) => f.key !== convertedField)
                  .map((f) => {
                    const value = teamValue(f.key) ?? 0;
                    return (
                      <NumberBox
                        key={f.key}
                        label={f.label}
                        value={round(value)}
                        note={shareOf(f, value)}
                      />
                    );
                  })}
                {durationFields.map((f) => (
                  <NumberBox key={f.key} label={timeLabel(f)} value={hours(teamValue(f.key))} />
                ))}
                <NumberBox label={t("daysReported")} value={String(report.daysReported)} />
                <NumberBox
                  label={t("reportPeopleSent")}
                  value={`${sent} / ${report.employees.length}`}
                />
              </div>
            </section>
          )}

          {/* One short line per caller. */}
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">{t("eachCaller")}</h3>
            <table className="w-full table-fixed overflow-hidden rounded-xl border border-line bg-surface text-sm">
              <thead className="bg-sunken text-xs text-muted">
                <tr>
                  <th className="w-[34%] px-2 py-2 text-left font-semibold">{t("colCallers")}</th>
                  {lead ? (
                    <>
                      <th className="px-2 py-2 text-right font-semibold">{t("leadsGiven")}</th>
                      <th className="px-2 py-2 text-right font-semibold">{t("callsMadePlain")}</th>
                      <th className="px-2 py-2 text-right font-semibold">
                        {converted?.label ?? t("converted")}
                      </th>
                      <th className="px-2 py-2 text-right font-semibold">{t("paidOutOfLeads")}</th>
                    </>
                  ) : (
                    <>
                      {calls && (
                        <th className="px-2 py-2 text-right font-semibold">{calls.label}</th>
                      )}
                      {converted && (
                        <th className="px-2 py-2 text-right font-semibold">{converted.label}</th>
                      )}
                      <th className="px-2 py-2 text-right font-semibold">{t("daysReported")}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {report.employees.map((e) => {
                  const l = personLead(e);
                  return (
                    <tr key={e.employeeId} className="border-t border-line">
                      <td className="px-2 py-2 font-medium break-words">{e.name}</td>
                      {lead ? (
                        <>
                          <td className="px-2 py-2 text-right tabular-nums">{l ? l.leads : "—"}</td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {l ? num(l.called) : "—"}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {converted ? round(personValue(e, converted.key) ?? 0) : "—"}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {l && l.converted !== null ? pct2(l.converted, l.leads) : "—"}
                          </td>
                        </>
                      ) : (
                        <>
                          {calls && (
                            <td className="px-2 py-2 text-right tabular-nums">
                              {round(personValue(e, calls.key) ?? 0)}
                            </td>
                          )}
                          {converted && (
                            <td className="px-2 py-2 text-right tabular-nums">
                              {round(personValue(e, converted.key) ?? 0)}
                            </td>
                          )}
                          <td className="px-2 py-2 text-right tabular-nums">{e.daysSent}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-line bg-sunken font-semibold">
                <tr>
                  <td className="px-2 py-2">{t("total")}</td>
                  {lead ? (
                    <>
                      <td className="px-2 py-2 text-right tabular-nums">{lead.leads}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{num(lead.called)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {converted ? round(teamValue(converted.key) ?? 0) : "—"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {lead.converted === null ? "—" : pct2(lead.converted, lead.leads)}
                      </td>
                    </>
                  ) : (
                    <>
                      {calls && (
                        <td className="px-2 py-2 text-right tabular-nums">
                          {round(callsTotal ?? 0)}
                        </td>
                      )}
                      {converted && (
                        <td className="px-2 py-2 text-right tabular-nums">
                          {round(teamValue(converted.key) ?? 0)}
                        </td>
                      )}
                      <td className="px-2 py-2 text-right tabular-nums">{report.daysReported}</td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <section className="flex flex-col gap-2 rounded-2xl border border-ink/20 bg-ink/5 p-3">
            <h3 className="font-semibold">{t("wholeTeamTotal")}</h3>
            {lead && <CalledBar called={lead.called} leads={lead.leads} />}
            {detailBoxes(
              lead,
              teamValue,
              report.daysReported,
              report.employees.reduce((a, e) => a + e.leaveDays, 0),
            )}
          </section>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {report.employees.map((e, index) => {
              const l = personLead(e);
              return (
                <section
                  key={e.employeeId}
                  className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3"
                >
                  <h3 className="font-semibold">
                    <span className="mr-2 text-sm font-normal text-muted">{index + 1}.</span>
                    {e.name}
                  </h3>
                  {l && <CalledBar called={l.called} leads={l.leads} />}
                  {detailBoxes(lead ? l : null, (k) => personValue(e, k), e.daysSent, e.leaveDays)}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {(workedOut || photoCount > 0) && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("eachEntry")}</h3>
          <StatsEntries entries={report.entries} names={names} />
        </section>
      )}

      <div>
        <Button variant="secondary" size="sm" asChild>
          <a href={`/api/stats/team/export?team=${teamId}&template=${report.templateId}&range=all`}>
            <Download className="size-4" aria-hidden /> {t("reportDownload")}
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Home → Team Stats → "Generate report": the picked template's full report in a
 * centred pop-up, fetched only when asked for. */
export function StatsReportButton({
  teamId,
  templateId,
  templateName,
}: {
  teamId: string;
  templateId: string;
  templateName: string;
}) {
  const t = useTranslations("stats");
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<StatsReport | null>(null);
  const [failed, setFailed] = useState(false);

  async function generate() {
    setOpen(true);
    setReport(null);
    setFailed(false);
    try {
      const res = await fetch(
        `/api/stats/report?team=${encodeURIComponent(teamId)}&template=${encodeURIComponent(templateId)}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error(String(res.status));
      setReport((await res.json()) as StatsReport);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={generate}>
        <FileBarChart className="size-4" aria-hidden /> {t("generateReport")}
      </Button>
      <CenterPopup
        open={open}
        onOpenChange={setOpen}
        title={t("reportTitle", { name: report?.meta.name ?? templateName })}
        wide
      >
        {failed ? (
          <p className="text-sm text-red">{t("reportFailed")}</p>
        ) : !report ? (
          <p className="text-sm text-muted" role="status">
            {t("reportLoading")}
          </p>
        ) : (
          <StatsReportView report={report} teamId={teamId} />
        )}
      </CenterPopup>
    </>
  );
}
