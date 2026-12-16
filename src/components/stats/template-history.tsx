"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import type { StatsReport } from "@/server/stats";
import { StatsReportView, StatsStatusChip } from "./stats-report";

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`);

/**
 * Stats templates → Template history (owner, 2026-12-16): every template of the team —
 * running, not started yet or ended, archived too — each with its full report (leads,
 * calls, conversions, every person's numbers over all its days). An ended template is
 * gone from Submit Stats but always stays here.
 */
export function TemplateHistory({
  teamId,
  teamChoices,
  reports,
}: {
  teamId: string;
  teamChoices: { id: string; name: string }[];
  reports: StatsReport[];
}) {
  const t = useTranslations("stats");
  const router = useRouter();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("templateHistory")}</h1>
          <p className="text-muted">{t("templateHistoryIntro")}</p>
        </div>
        <Button variant="secondary" asChild>
          <Link href={`/stats/template?team=${teamId}`}>
            <ArrowLeft /> {t("backToTemplates")}
          </Link>
        </Button>
      </div>

      {teamChoices.length > 1 && (
        <Field label={t("team")} className="max-w-sm">
          <Select
            value={teamId}
            onChange={(e) => router.push(`/stats/template?team=${e.target.value}&view=history`)}
          >
            {teamChoices.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {reports.length === 0 ? (
        <p className="text-muted">{t("noTemplatesYet")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((report, index) => (
            <li key={report.templateId}>
              <details
                open={index === 0}
                className="group rounded-2xl border border-line bg-surface"
              >
                <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span className="font-semibold">{report.meta.name}</span>
                  <StatsStatusChip status={report.meta.status} />
                  {report.meta.archived && (
                    <span className="text-xs text-muted">({t("archived")})</span>
                  )}
                  <span className="text-sm text-muted">
                    {report.lead
                      ? `${t("totalLeads")} ${report.lead.leads} · ${t("converted")} ${
                          report.lead.converted ?? "—"
                        } · ${pct(report.lead.conversion)}`
                      : `${t("reportDaysReported")} ${report.daysReported}`}
                  </span>
                  <ChevronDown
                    className="ml-auto size-5 text-muted transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <div className="border-t border-line px-4 py-4">
                  <StatsReportView report={report} teamId={teamId} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
