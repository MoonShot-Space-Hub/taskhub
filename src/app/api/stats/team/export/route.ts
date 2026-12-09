import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { canSeeTeamStats } from "@/lib/stats";
import { getCurrentEmployee } from "@/lib/session";
import { buildXlsx, type Cell } from "@/lib/xlsx";
import { loadDirectory } from "@/server/directory";
import { loadTeamStats, type MyStatsRange } from "@/server/stats";

function isRange(value: string | null): value is MyStatsRange {
  return value === "today" || value === "week" || value === "month";
}

/** Excel of a team's stats (the HOD's/company-wide "Team Stats" card): a Consolidated
 * sheet (one row per campaign) and a By Employee sheet (one row per employee, or per
 * employee × campaign when the team reports more than one). */
export async function GET(request: Request) {
  const me = await getCurrentEmployee();
  const url = new URL(request.url);
  const teamId = url.searchParams.get("team") ?? "";
  const range = url.searchParams.get("range");
  if (!canSeeTeamStats(me, teamId) || !isRange(range)) {
    return new NextResponse(null, { status: 404 });
  }

  const { teams, people } = await loadDirectory();
  const teamName = teams.find((t) => t.id === teamId)?.name ?? "";
  const rosterIds = people
    .filter(
      (p) =>
        p.active && !p.isHidden && (p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)),
    )
    .map((p) => p.id);
  const data = await loadTeamStats(me, teamId, range, rosterIds);
  if (!data) return new NextResponse(null, { status: 404 });

  const t = await getTranslations("stats");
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
      emp.submittedToday ? t("submittedToday") : t("notSubmittedToday"),
      ...(hasCampaigns ? [c.campaign] : []),
      ...data.fields.map((f) => (c.totals[f.key] !== undefined ? c.totals[f.key]! : null)),
      c.connectionRate !== null ? Math.round(c.connectionRate * 1000) / 10 : null,
    ]),
  );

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
  ]);

  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="MV-Connect-Team-Stats-${teamName}-${range}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
