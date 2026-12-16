"use client";

import { Download, FileBarChart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CenterPopup } from "@/components/ui/center-popup";
import { statsDayLabel, type StatsTemplateStatus } from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { StatsReport } from "@/server/stats";

function round(value: number | string | undefined): string {
  if (value === undefined) return "—";
  if (typeof value !== "number") return value;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`);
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
      {t(`status.${status}`)}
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

/**
 * One stats template's full report (owner, 2026-12-16): its dates and status, the
 * leads picture (leads, calls made, pending, converted, conversion), totals of every
 * field over all its days, and one row per caller with a Total row. Used by Home's
 * "Generate report" pop-up and by Template history.
 */
export function StatsReportView({ report, teamId }: { report: StatsReport; teamId: string }) {
  const t = useTranslations("stats");
  const numberFields = report.fields.filter((f) => f.type !== "text" && f.type !== "choice");
  const sent = report.employees.filter((e) => e.daysSent > 0).length;
  const campaigns = report.consolidated.length > 0 ? report.consolidated : [];
  const lead = report.lead;

  const tiles: [string, string][] = [
    ...(lead
      ? ([
          [t("totalLeads"), String(lead.leads)],
          [t("callsMade"), num(lead.called)],
          [t("callsPending"), num(lead.pending)],
          [t("converted"), num(lead.converted)],
          [t("conversion"), pct(lead.conversion)],
        ] as [string, string][])
      : []),
    [t("reportDaysReported"), String(report.daysReported)],
    [t("reportPeopleSent"), `${sent} / ${report.employees.length}`],
  ];

  // Per-person field total: their numbers summed over campaigns (sum / count fields
  // only make sense added up; one campaign is the usual case).
  const personTotal = (e: StatsReport["employees"][number], key: string) => {
    const values = e.campaigns.map((c) => c.totals[key]).filter((v) => v !== undefined);
    if (values.length === 0) return undefined;
    if (values.length === 1) return values[0];
    return values.every((v) => typeof v === "number")
      ? (values as number[]).reduce((a, b) => a + b, 0)
      : values[values.length - 1];
  };
  const teamTotal = (key: string) => {
    const values = campaigns.map((c) => c.totals[key]).filter((v) => v !== undefined);
    if (values.length === 0) return undefined;
    return values.every((v) => typeof v === "number")
      ? (values as number[]).reduce((a, b) => a + b, 0)
      : values[values.length - 1];
  };

  const th = "px-3 py-2 text-right font-semibold whitespace-nowrap";
  const td = "px-3 py-2 text-right tabular-nums whitespace-nowrap";
  const sticky = "sticky left-0 z-10";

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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-sunken px-3 py-2">
            <p className="truncate text-xs text-muted">{label}</p>
            <p className="text-lg font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      {campaigns.length > 0 && numberFields.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("reportFieldTotals")}</h3>
          {campaigns.map((c) => (
            <div key={c.campaign} className="flex flex-col gap-1.5">
              {campaigns.length > 1 && (
                <p className="text-sm font-medium text-muted">{c.campaign || "—"}</p>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {report.fields.map(
                  (f) =>
                    c.totals[f.key] !== undefined && (
                      <div key={f.key} className="rounded-xl border border-line px-3 py-2">
                        <p className="truncate text-xs text-muted">{f.label}</p>
                        <p className="font-semibold tabular-nums">{round(c.totals[f.key])}</p>
                      </div>
                    ),
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{t("reportByPerson")}</h3>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="bg-sunken">
              <tr>
                <th className={cn(th, sticky, "bg-sunken text-left")}>{t("employee")}</th>
                <th className={th}>{t("reportDaysSent")}</th>
                {lead && (
                  <>
                    <th className={cn(th, "border-l border-line")}>{t("totalLeads")}</th>
                    <th className={th}>{t("callsMade")}</th>
                    <th className={th}>{t("callsPending")}</th>
                    <th className={th}>{t("converted")}</th>
                    <th className={th}>{t("conversion")}</th>
                  </>
                )}
                {numberFields.map((f, i) => (
                  <th key={f.key} className={cn(th, i === 0 && "border-l border-line")}>
                    {f.label}
                  </th>
                ))}
                <th className={cn(th, "border-l border-line")}>{t("leaveDays")}</th>
              </tr>
            </thead>
            <tbody>
              {report.employees.map((e) => (
                <tr key={e.employeeId} className="border-t border-line">
                  <td
                    className={cn("px-3 py-2 font-medium whitespace-nowrap", sticky, "bg-surface")}
                  >
                    {e.name}
                  </td>
                  <td className={td}>{e.daysSent}</td>
                  {lead && (
                    <>
                      <td className={cn(td, "border-l border-line")}>
                        {e.lead && e.lead.leads > 0 ? e.lead.leads : "—"}
                      </td>
                      <td className={td}>
                        {e.lead && e.lead.leads > 0 ? num(e.lead.called) : "—"}
                      </td>
                      <td className={td}>
                        {e.lead && e.lead.leads > 0 ? num(e.lead.pending) : "—"}
                      </td>
                      <td className={td}>
                        {e.lead && e.lead.leads > 0 ? num(e.lead.converted) : "—"}
                      </td>
                      <td className={td}>
                        {e.lead && e.lead.leads > 0 ? pct(e.lead.conversion) : "—"}
                      </td>
                    </>
                  )}
                  {numberFields.map((f, i) => (
                    <td key={f.key} className={cn(td, i === 0 && "border-l border-line")}>
                      {round(personTotal(e, f.key))}
                    </td>
                  ))}
                  <td className={cn(td, "border-l border-line")}>{e.leaveDays}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line bg-sunken font-semibold">
              <tr>
                <td className={cn("px-3 py-2", sticky, "bg-sunken")}>{t("total")}</td>
                <td className={td}>{report.daysReported}</td>
                {lead && (
                  <>
                    <td className={cn(td, "border-l border-line")}>{lead.leads}</td>
                    <td className={td}>{num(lead.called)}</td>
                    <td className={td}>{num(lead.pending)}</td>
                    <td className={td}>{num(lead.converted)}</td>
                    <td className={td}>{pct(lead.conversion)}</td>
                  </>
                )}
                {numberFields.map((f, i) => (
                  <td key={f.key} className={cn(td, i === 0 && "border-l border-line")}>
                    {round(teamTotal(f.key))}
                  </td>
                ))}
                <td className={cn(td, "border-l border-line")}>
                  {report.employees.reduce((a, e) => a + e.leaveDays, 0)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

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
