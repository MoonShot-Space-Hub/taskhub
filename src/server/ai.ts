import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { istDate } from "@/lib/dates";
import { istToIso } from "@/lib/when";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * The AI layer (Version 2.0). One place that knows whether AI is set up, which model to
 * use, whether a feature is switched on (table ai_settings), how much a person may use
 * per day, and that logs every call (ai_runs, append-only). Keys only come from env vars
 * (ANTHROPIC_API_KEY on Vercel) — never from the database, the request or the chat.
 */

/** Main model (assistant). Env var first, so it can change without a new deploy. */
export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
/** Cheaper model for short jobs (fill a task from one sentence). */
export const AI_MODEL_CHEAP = process.env.ANTHROPIC_MODEL_CHEAP || "claude-haiku-5-5";

/** AI calls one person may make per day, per feature (keeps the monthly bill small). */
export const DAILY_LIMIT: Record<string, number> = {
  assistant: 40,
  smart_create: 60,
  ai_report: 10,
};

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
export function claude(): Anthropic | null {
  if (!aiConfigured()) return null;
  client ??= new Anthropic();
  return client;
}

type Db = ReturnType<typeof createServiceClient>;

/** Switched on in ai_settings (on by default; an admin can switch a feature off). */
export async function featureOn(db: Db, feature: string): Promise<boolean> {
  const { data } = await db
    .from("ai_settings")
    .select("enabled")
    .eq("feature", feature)
    .maybeSingle<{ enabled: boolean }>();
  return data?.enabled !== false;
}

/**
 * True while this person still has calls left today (India day, from midnight) for this
 * feature. If the count cannot be read, the answer is "no" (never unlimited).
 */
export async function underDailyLimit(db: Db, employeeId: string, feature: string) {
  const since = istToIso(istDate(), "00:00");
  const { count, error } = await db
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", employeeId)
    .eq("feature", feature)
    .gte("created_at", since);
  if (error || count === null) {
    console.error("AI daily limit: could not count runs:", error?.message);
    return false;
  }
  // PR-03 (AP-033): a feature name missing from DAILY_LIMIT now fails closed (0/day)
  // instead of silently defaulting to a loose 30/day — a future AI feature added to
  // the code without also adding its own limit here is caught at review/test time
  // instead of quietly getting an unintended allowance.
  return count < (DAILY_LIMIT[feature] ?? 0);
}

/** Every AI call is logged (golden rule 11). Never throws. */
export async function logRun(
  db: Db,
  run: {
    feature: string;
    employeeId: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    startedAt: number;
    status: "ok" | "error" | "refused" | "rate_limited";
    error?: string;
    tools?: string[];
  },
) {
  const { error } = await db.from("ai_runs").insert({
    feature: run.feature,
    employee_id: run.employeeId,
    provider: "anthropic",
    model: run.model,
    input_tokens: run.inputTokens,
    output_tokens: run.outputTokens,
    duration_ms: Date.now() - run.startedAt,
    status: run.status,
    error: run.error?.slice(0, 500) ?? null,
    tools: run.tools ?? [],
  });
  if (error) console.error("Could not log AI run:", error.message);
}

/** A short, safe reason for the person (no keys, no raw provider messages). */
export function aiFailure(error: unknown): string {
  if (error instanceof Anthropic.RateLimitError) return "busy";
  if (error instanceof Anthropic.AuthenticationError) return "notSetUp";
  if (error instanceof Anthropic.APIError) return "failed";
  return "failed";
}
