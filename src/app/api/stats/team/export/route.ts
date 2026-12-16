import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { canSeeTeamStats } from "@/lib/stats";
import { getCurrentEmployee } from "@/lib/session";
import { buildXlsx, type Cell } from "@/lib/xlsx";
import { loadDirectory } from "@/server/directory";
import { loadTeamStats, type MyStatsRange, type StatsRangeInput } from "@/server/stats";

function isRange(value: string | null): value is MyStatsRange {
  return (
    value === "today" ||
    value === "week" ||
    value === "month" ||
    value === "custom" ||
    value === "event" ||
    value === "all"
  );
}

/** Excel of a team's stats (the HOD's/company-wide "Team Stats" card): a Consolidated
 * sheet (one row per campaign) and a By Employee sheet (one row per employee, or per
 * employee × campaign when the team reports more than one) — for whichever range
 * and, optionally, single person the card itself is currently showing. */
export async function GET(request: Request) {
  const me = await getCurrentEmployee();
  const url = new URL(request.url);
  const teamId = url.searchParams.get("team") ?? "";
  const range = url.searchParams.get("range");
  const personId = url.searchParams.get("person") || null;
  const templateId = url.searchParams.get("template") || null;
  if (!canSeeTeamStats(me, teamId) || !isRange(range)) {
    return new NextResponse(null, { status: 404 });
  }
  const rangeInput: StatsRangeInput = {
    range,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  };

  const { teams, people } = await loadDirectory();
  const teamName = teams.find((t) => t.id === teamId)?.name ?? "";
  const rosterIds = people
    .filter(
      (p) =>
        p.active && !p.isHidden && (p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)),
    )
    .map((p) => p.id);
  const data = await loadTeamStats(me, teamId, rangeInput, rosterIds, personId, templateId);
  if (!data) return new NextResponse(null, { status: 404 });

  const t = await getTranslations("stats");
  // Excel file names: keep letters, numbers, spaces and dashes only.
  const templateName = (data.templates.find((x) => x.id === data.templateId)?.name ?? "").replace(
    /[^\w -]/g,
    "",
  );
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const fieldHeaders = data.fields.map((f) => f.label);
  const hasCampaigns = data.campaigns.length > 0;

  const consolidatedRows: Cell[][] = data.consolidated.map((c) => [
    ...(hasCampaigns ? [c.campaign] : []),
    ...data.fields.map((f) => (c.totals[f.key] !== undefined ? c.totals[f.key]! : null)),
    c.connectionRate !== null ? Math.round(c.connectionRate * 1000) / 10 : null,
  ]);

  const employeeRows: Cell[][] = data.employees.flatMap((emp) =>
    (emp.campaigns.length > 0
      ? emp.campaigns
      : [{ campaign: "", totals: {}, connectionRate: null }]
    ).map((c) => [
      name(emp.employeeId),
      emp.onLeaveToday
        ? t("onLeave")
        : emp.submittedToday
          ? t("submittedToday")
          : t("notSubmittedToday"),
      ...(hasCampaigns ? [c.campaign] : []),
      ...data.fields.map((f) => (c.totals[f.key] !== undefined ? c.totals[f.key]! : null)),
      c.connectionRate !== null ? Math.round(c.connectionRate * 1000) / 10 : null,
    ]),
  );

  // Leads sheet, like Sagar's own call report (owner, 2026-12-12) — event templates only.
  const pct = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 10);
  const leadRows: Cell[][] = data.employees
    .filter((emp) => emp.lead)
    .map((emp) => [
      name(emp.employeeId),
      emp.lead!.leads,
      emp.lead!.called,
      emp.lead!.pending,
      emp.lead!.converted,
      pct(emp.lead!.conversion),
      emp.leaveDays,
    ]);
  const leadSheet = data.lead
    ? [
        {
          name: "Leads",
          rows: [
            [
              "Caller",
              "Leads",
              "Calls made",
              "Calls pending",
              "Converted",
              "Conversion %",
              "Days on leave",
            ],
            ...leadRows,
            [
              "Total",
              data.lead.leads,
              data.lead.called,
              data.lead.pending,
              data.lead.converted,
              pct(data.lead.conversion),
              null,
            ],
          ] as Cell[][],
        },
      ]
    : [];

  const bytes = buildXlsx([
    {
      name: "Consolidated",
      rows: [
        [...(hasCampaigns ? ["Campaign"] : []), ...fieldHeaders, "Connection Rate %"],
        ...consolidatedRows,
      ],
    },
    {
      name: "By Employee",
      rows: [
        [
          "Employee",
          "Today",
          ...(hasCampaigns ? ["Campaign"] : []),
          ...fieldHeaders,
          "Connection Rate %",
        ],
        ...employeeRows,
      ],
    },
    ...leadSheet,
  ]);

  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="MV-Connect-Team-Stats-${teamName}-${templateName}-${range}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
