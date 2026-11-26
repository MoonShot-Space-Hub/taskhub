import { NextResponse } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { loadDashboardSummary } from "@/server/home-dashboard-summary";

/** Home's heaviest sections, loaded a moment after the page itself (owner, 2026-11-25). */
export async function GET() {
  const me = await getCurrentEmployee();
  const summary = await loadDashboardSummary(me);
  if (!summary) return NextResponse.json({ ok: false }, { status: 403 });
  return NextResponse.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
}
