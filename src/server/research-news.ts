import "server-only";
import { timingSafeEqual } from "node:crypto";
import { ZodError } from "zod";
import { type NewsItem, researchNewsRow } from "@/lib/research-news";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Knowledge → News. The MV Research Lab connector pushes stories in through
 * `/api/integrations/research/*` with `Authorization: Bearer RESEARCH_CONNECTOR_TOKEN`;
 * writes use the service client (no signed-in person). Reading is the News page,
 * through the person's own session (RLS: everyone signed in).
 */

/** True when the request carries the connector's token (constant-time compare). */
export function connectorAllowed(authorization: string | null): boolean {
  const secret = process.env.RESEARCH_CONNECTOR_TOKEN ?? "";
  const given = authorization?.replace(/^Bearer\s+/i, "") ?? "";
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export type SaveResult =
  | { ok: true; id: string; created: boolean }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

function invalid(e: unknown): SaveResult {
  if (e instanceof ZodError) {
    const where = e.issues
      .slice(0, 3)
      .map((i) => i.path.join(".") || "body")
      .join(", ");
    return { ok: false, status: 400, error: `invalid field(s): ${where}` };
  }
  return { ok: false, status: 400, error: "invalid body" };
}

async function exists(externalId: string): Promise<boolean | null> {
  const { data, error } = await createServiceClient(null)
    .from("research_news")
    .select("external_id")
    .eq("external_id", externalId)
    .maybeSingle();
  if (error) {
    console.error("research_news read failed", error.message);
    return null;
  }
  return Boolean(data);
}

/**
 * Save one story. `mode`: "create" refuses an id that is already there (409, the
 * connector then calls update), "update" refuses a missing one (404), "upsert" takes
 * either (batch).
 */
export async function saveResearchNews(
  raw: unknown,
  mode: "create" | "update" | "upsert",
  externalId?: string,
): Promise<SaveResult> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid(null);
  let row;
  try {
    row = researchNewsRow({
      ...(raw as Record<string, unknown>),
      ...(externalId ? { external_id: externalId } : {}),
    });
  } catch (e) {
    return invalid(e);
  }
  const already = await exists(row.external_id);
  if (already === null) return { ok: false, status: 500, error: "database error" };
  if (mode === "create" && already) return { ok: false, status: 409, error: "already exists" };
  if (mode === "update" && !already) return { ok: false, status: 404, error: "not found" };

  const { error } = await createServiceClient(null)
    .from("research_news")
    .upsert(row, { onConflict: "external_id" });
  if (error) {
    console.error("research_news save failed", error.message);
    return { ok: false, status: 500, error: "database error" };
  }
  return { ok: true, id: row.external_id, created: !already };
}

/** The connector's status check: is this story here? */
export async function researchNewsExists(externalId: string) {
  return exists(externalId);
}

const NEWS_LIMIT = 300;

/** Newest stories first, for the News page (session client, RLS). */
export async function loadResearchNews(): Promise<NewsItem[]> {
  const db = await createSessionClient();
  const { data, error } = await db
    .from("research_news")
    .select(
      "external_id, title, department, category, source, source_url, published_at, received_at, summary, key_takeaways, why_it_matters, ai_generated, content_notice",
    )
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("received_at", { ascending: false })
    .limit(NEWS_LIMIT);
  if (error) {
    console.error("research_news load failed", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.external_id,
    title: r.title,
    department: r.department,
    category: r.category,
    source: r.source,
    url: r.source_url,
    publishedAt: r.published_at ?? r.received_at,
    summary: r.summary,
    takeaways: Array.isArray(r.key_takeaways)
      ? r.key_takeaways.filter((x: unknown): x is string => typeof x === "string")
      : [],
    whyItMatters: r.why_it_matters,
    aiGenerated: r.ai_generated,
    notice: r.content_notice,
  }));
}
