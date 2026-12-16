import { NextResponse } from "next/server";
import { canSeeTeamStats } from "@/lib/stats";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadStatsReport } from "@/server/stats";

/** One stats template's full report (Home → Team Stats → "Generate report", owner
 * 2026-12-16): every day of the template so far, every field, every caller. Same
 * reach as Team Stats itself (`canSeeTeamStats`); Management sees approved days only. */
export async function GET(request: Request) {
  const me = await getCurrentEmployee();
  const url = new URL(request.url);
  const teamId = url.searchParams.get("team") ?? "";
  const templateId = url.searchParams.get("template") || null;
  if (!canSeeTeamStats(me, teamId)) return new NextResponse(null, { status: 404 });
  const { people } = await loadDirectory();
  const report = await loadStatsReport(me, teamId, templateId, people);
  if (!report) return new NextResponse(null, { status: 404 });
  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}
