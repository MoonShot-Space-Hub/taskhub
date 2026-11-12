import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  REPORT_PERIODS,
  REPORT_SCOPES,
  periodRange,
  summarizeTasks,
  type ReportNumbers,
  type ReportScope,
  type ReportTask,
} from "@/lib/ai-reports";
import { istDate } from "@/lib/dates";
import { hasCompanyView } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import { AI_MODEL, aiFailure, claude, featureOn, logRun, underDailyLimit } from "./ai";
import { aiAllowed } from "./ai-access";
import { loadDirectory } from "./directory";

/**
 * AI reports (Version 2.6): a person picks whose work (mine / a team / the company) and
 * a period; the server works out the numbers from the tasks, the AI writes them up, and
 * the report is saved (reports.kind = 'ai_report'). Only people with AI reports (the
 * Super Admin, the Admins, or anyone the Super Admin allowed) can make one, and only for
 * work they may see: their own, teams they lead, or everything with the company view.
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

type TaskRow = {
  code: string;
  title: string;
  status: string;
  due_date: string;
  done_at: string | null;
  created_at: string;
  owner_id: string;
  blocker: string | null;
};

function systemPrompt(scopeWords: string) {
  return [
    "You write a short work report for an office team in India (Malkansview).",
    `The report is about ${scopeWords}.`,
    "Use ONLY the numbers and tasks in the data. Never invent numbers, names or tasks.",
    "Mention task codes (like T-00042) when you name a task.",
    "Write in plain, simple English that a new employee understands. Be kind and practical.",
    "Format: these sections with '## ' headings — Summary, What got done, What needs attention, Suggestions.",
    "Use short '- ' bullet lists. You may use **bold**. No tables, no other formatting.",
    "Keep it under 350 words. If there is little data, say so briefly.",
  ].join("\n");
}

export async function createAiReport(
  actor: CurrentEmployee,
  input: { scope: unknown; teamId: unknown; period: unknown },
): Promise<ReportResult> {
  const ai = claude();
  if (!ai) return { ok: false, error: "notSetUp" };
  const scope = REPORT_SCOPES.find((s) => s === input.scope);
  const period = REPORT_PERIODS.find((p) => p === input.period);
  if (!scope || !period) return { ok: false, error: "notAllowed" };

  const db = createServiceClient(actor.id);
  if (!(await aiAllowed(db, actor, "reports"))) return { ok: false, error: "noAccess" };
  if (!(await featureOn(db, "ai_report"))) return { ok: false, error: "off" };

  const directory = await loadDirectory();
  const choices = reportChoices(actor, directory.teams);
  if (!choices.scopes.includes(scope)) return { ok: false, error: "notAllowed" };
  const teamId = scope === "team" ? String(input.teamId ?? "") : null;
  if (teamId !== null && !choices.teamIds.includes(teamId))
    return { ok: false, error: "notAllowed" };
  if (!(await underDailyLimit(db, actor.id, "ai_report"))) return { ok: false, error: "limit" };

  const today = istDate();
  const range = periodRange(period, today);
  // Open tasks now, plus tasks finished since the start of the period.
  const since = new Date(`${range.start}T00:00:00+05:30`).toISOString();
  let rows: TaskRow[];
  try {
    rows = await fetchAll<TaskRow>((from, to) => {
      let q = db
        .from("tasks")
        .select("code, title, status, due_date, done_at, created_at, owner_id, blocker")
        // Values with "." or ":" must be quoted inside or=(…).
        .or(`status.not.in.(done,cancelled),done_at.gte."${since}",created_at.gte."${since}"`)
        .order("created_at")
        .range(from, to);
      if (scope === "me") q = q.eq("owner_id", actor.id);
      if (scope === "team") q = q.eq("team_id", teamId!);
      return q;
    });
  } catch (error) {
    console.error("AI report: could not read tasks:", error);
    return { ok: false, error: "failed" };
  }
  const tasks: ReportTask[] = rows.map((r) => ({
    code: r.code,
    title: r.title,
    status: r.status,
    dueDate: r.due_date,
    doneAt: r.done_at,
    createdAt: r.created_at,
    ownerId: r.owner_id,
    blocker: r.blocker,
  }));
  const numbers = summarizeTasks(tasks, range, today);

  const nameOf = new Map(directory.people.map((p) => [p.id, p.name]));
  const teamName = teamId ? (directory.teams.find((t) => t.id === teamId)?.name ?? "the team") : "";
  const scopeWords =
    scope === "me"
      ? `the work of ${actor.name}`
      : scope === "team"
        ? `the ${teamName} team`
        : "the whole company";
  const data = {
    ...numbers,
    today,
    people:
      scope === "me"
        ? []
        : numbers.people.map((p) => ({ ...p, name: nameOf.get(p.id) ?? "Someone" })),
  };

  const startedAt = Date.now();
  let inputTokens = 0;
  let outputTokens = 0;
  try {
    const response = await ai.messages.create({
      model: AI_MODEL,
      max_tokens: 4000,
      output_config: { effort: "low" },
      system: systemPrompt(scopeWords),
      messages: [
        {
          role: "user",
          content: `Period: ${range.start} to ${range.end}. Data (JSON):\n${JSON.stringify(data)}`,
        },
      ],
    });
    inputTokens = response.usage.input_tokens;
    outputTokens = response.usage.output_tokens;
    if (response.stop_reason === "refusal") {
      await logRun(db, {
        feature: "ai_report",
        employeeId: actor.id,
        model: AI_MODEL,
        inputTokens,
        outputTokens,
        startedAt,
        status: "refused",
      });
      return { ok: false, error: "refused" };
    }
    const body = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    await logRun(db, {
      feature: "ai_report",
      employeeId: actor.id,
      model: AI_MODEL,
      inputTokens,
      outputTokens,
      startedAt,
      status: "ok",
    });
    if (!body) return { ok: false, error: "failed" };

    const { data: saved, error } = await db
      .from("reports")
      .insert({
        kind: "ai_report",
        scope: scope === "me" ? "person" : scope,
        employee_id: actor.id,
        team_id: teamId,
        period_start: range.start,
        period_end: range.end,
        body: body.slice(0, 20_000),
        data: { ...data, scopeWords } satisfies ReportNumbers & Record<string, unknown>,
        ai_generated: true,
      })
      .select("id")
      .single<{ id: string }>();
    if (error || !saved) {
      console.error("AI report: could not save:", error?.message);
      return { ok: false, error: "failed" };
    }
    return { ok: true, id: saved.id };
  } catch (error) {
    await logRun(db, {
      feature: "ai_report",
      employeeId: actor.id,
      model: AI_MODEL,
      inputTokens,
      outputTokens,
      startedAt,
      status: error instanceof Anthropic.RateLimitError ? "rate_limited" : "error",
      error: error instanceof Error ? error.message : "unknown",
    });
    const reason = aiFailure(error);
    return {
      ok: false,
      error: reason === "notSetUp" ? "notSetUp" : reason === "busy" ? "busy" : "failed",
    };
  }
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
