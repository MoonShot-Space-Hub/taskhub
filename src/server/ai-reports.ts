import "server-only";
import { REPORT_SCOPES, type ReportScope } from "@/lib/ai-reports";
import { hasCompanyView } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * AI reports (Version 2.6, closed in PR-03/AP-001): a person used to pick whose work
 * (mine / a team / the company) and a period; the server worked out the numbers from
 * the tasks, the AI wrote them up, and the report was saved (reports.kind = 'ai_report').
 * `createAiReport()` below is now a hard, unconditional refusal — see its own comment.
 */

export type ReportError =
  "notSetUp" | "noAccess" | "off" | "limit" | "busy" | "failed" | "refused" | "notAllowed";
export type ReportResult = { ok: true; id: string } | { ok: false; error: ReportError };

/** Whose work this person may report on. */
export function reportChoices(
  me: CurrentEmployee,
  teams: { id: string; isHidden: boolean }[],
): { scopes: ReportScope[]; teamIds: string[] } {
  const company = hasCompanyView(me);
  const teamIds = company ? teams.filter((t) => !t.isHidden).map((t) => t.id) : [...me.leadTeamIds];
  return {
    scopes: REPORT_SCOPES.filter(
      (s) => s === "me" || (s === "team" ? teamIds.length > 0 : company),
    ),
    teamIds,
  };
}

/**
 * AI Reports is gone everywhere, Founder and Super Admin included (owner, Version
 * 2.54: "AI reports... Gone everywhere, Founder and Super Admin included"). The page
 * itself is closed (reports/layout.tsx, PR-03); this closes the one thing that could
 * still generate a NEW report even with the page gone — unconditionally, regardless
 * of any AI access grant or access level (the production audit, PERM-001/AP-001,
 * found this was the one "removed" AI feature with no real guard left: Super Admin
 * and the Admins passed `hasAiByLevel()` unconditionally, with no `ai_access` row
 * needed at all). Earlier, already-saved reports stay readable
 * (`loadMyAiReports` below) — only making a new one is blocked. This does not touch
 * `aiAllowed()`/`hasAiByLevel()` themselves or the AI daily-limit machinery, which
 * Smart Create still depends on and must keep working exactly as before.
 */
export async function createAiReport(
  _actor: CurrentEmployee,
  _input: { scope: unknown; teamId: unknown; period: unknown },
): Promise<ReportResult> {
  return { ok: false, error: "notAllowed" };
}

export type SavedReport = {
  id: string;
  scope: "person" | "team" | "company";
  teamId: string | null;
  periodStart: string;
  periodEnd: string;
  body: string;
  createdAt: string;
};

/** My last AI reports, newest first (read through RLS). */
export async function loadMyAiReports(me: CurrentEmployee): Promise<SavedReport[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("reports")
    .select("id, scope, team_id, period_start, period_end, body, created_at")
    .eq("kind", "ai_report")
    .eq("employee_id", me.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) console.error("AI report: could not list:", error.message);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    scope: r.scope as SavedReport["scope"],
    teamId: (r.team_id as string | null) ?? null,
    periodStart: r.period_start as string,
    periodEnd: r.period_end as string,
    body: r.body as string,
    createdAt: r.created_at as string,
  }));
}
