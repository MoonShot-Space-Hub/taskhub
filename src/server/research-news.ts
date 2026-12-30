import "server-only";
import { timingSafeEqual } from "node:crypto";
import { ZodError } from "zod";
import {
  isStaleNews,
  NEWS_KEEP_HOURS,
  newsDigests,
  type NewsItem,
  researchNewsRow,
  type ResearchNewsRow,
} from "@/lib/research-news";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { notify } from "./notify";

/**
 * Knowledge → News. The MV Research Lab connector pushes headlines in through
 * `/api/integrations/research/*` with `Authorization: Bearer RESEARCH_CONNECTOR_TOKEN`;
 * writes use the service client (no signed-in person). Only the last 24 hours are
 * kept — older stories are skipped here and removed hourly by pg_cron (migration 9300).
 * Reading is the News page, through the person's own session (RLS: Super Admin all,
 * everyone else only their own departments' stories).
 */

/** True when the request carries the connector's token (constant-time compare). */
export function connectorAllowed(authorization: string | null): boolean {
  const secret = process.env.RESEARCH_CONNECTOR_TOKEN ?? "";
  const given = authorization?.replace(/^Bearer\s+/i, "") ?? "";
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export type SaveResult =
  | { ok: true; id: string; created: boolean; skipped?: "older than 24 hours" }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

type Db = ReturnType<typeof createServiceClient>;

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

/** Team slug → id, read once per request (a dozen rows). */
export async function loadTeamIdsBySlug(db: Db): Promise<Map<string, string> | null> {
  const { data, error } = await db.from("teams").select("id, slug");
  if (error) {
    console.error("teams read failed", error.message);
    return null;
  }
  return new Map((data ?? []).map((t) => [t.slug as string, t.id as string]));
}

async function exists(db: Db, externalId: string): Promise<boolean | null> {
  const { data, error } = await db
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
 * either (batch). A story older than 24 hours is acknowledged but not stored.
 */
export async function saveResearchNews(
  raw: unknown,
  mode: "create" | "update" | "upsert",
  ctx: { db: Db; teams: ReadonlyMap<string, string> },
  externalId?: string,
): Promise<SaveResult> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid(null);
  let row: ResearchNewsRow;
  try {
    row = researchNewsRow(
      {
        ...(raw as Record<string, unknown>),
        ...(externalId ? { external_id: externalId } : {}),
      },
      ctx.teams,
    );
  } catch (e) {
    return invalid(e);
  }
  if (isStaleNews(row.published_at)) {
    return { ok: true, id: row.external_id, created: false, skipped: "older than 24 hours" };
  }
  if (mode !== "upsert") {
    const already = await exists(ctx.db, row.external_id);
    if (already === null) return { ok: false, status: 500, error: "database error" };
    if (mode === "create" && already) return { ok: false, status: 409, error: "already exists" };
    if (mode === "update" && !already) return { ok: false, status: 404, error: "not found" };
  }
  const { error } = await ctx.db.from("research_news").upsert(row, { onConflict: "external_id" });
  if (error) {
    console.error("research_news save failed", error.message);
    return { ok: false, status: 500, error: "database error" };
  }
  return { ok: true, id: row.external_id, created: mode === "create" };
}

/** The service client + team map one connector request needs, or null on a DB error. */
export async function newsWriteContext() {
  const db = createServiceClient(null);
  const teams = await loadTeamIdsBySlug(db);
  return teams ? { db, teams } : null;
}

/** The connector's status check: is this story here? */
export async function researchNewsExists(externalId: string) {
  return exists(createServiceClient(null), externalId);
}

const NEWS_LIMIT = 200;

/** The last 24 hours, newest first, that this person may see (session client, RLS). */
export async function loadResearchNews(): Promise<NewsItem[]> {
  const db = await createSessionClient();
  const since = new Date(Date.now() - NEWS_KEEP_HOURS * 3_600_000).toISOString();
  const { data, error } = await db
    .from("research_news")
    .select(
      "external_id, title, department, source, source_url, published_at, received_at, summary, relevance",
    )
    .gte("received_at", since)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(NEWS_LIMIT);
  if (error) {
    console.error("research_news load failed", error.message);
    return [];
  }
  return (data ?? [])
    .map((r) => ({
      id: r.external_id as string,
      title: r.title as string,
      department: r.department as string,
      source: r.source as string,
      url: r.source_url as string,
      publishedAt: (r.published_at ?? r.received_at) as string,
      summary: r.summary as string | null,
      relevance: (r.relevance as number | null) ?? 0,
    }))
    .filter((n) => !isStaleNews(n.publishedAt));
}

/**
 * Once a day (the 5-minute tick, morning window): "N new updates for you" to everyone
 * with something new in the last 24 hours, in the bell and as a phone alert. Returns
 * how many people were told.
 */
export async function sendNewsDigest(db: Db): Promise<number> {
  const since = new Date(Date.now() - NEWS_KEEP_HOURS * 3_600_000).toISOString();
  const [news, people, extra, leads] = await Promise.all([
    db
      .from("research_news")
      .select("title, team_ids, relevance, published_at, received_at")
      .is("archived_at", null)
      .gte("received_at", since)
      .limit(1000),
    db.from("employees").select("id, access_level, main_team_id").eq("active", true),
    db.from("employee_teams").select("employee_id, team_id").is("removed_at", null),
    db.from("team_leads").select("employee_id, team_id").is("removed_at", null),
  ]);
  const failed = news.error ?? people.error ?? extra.error ?? leads.error;
  if (failed) throw new Error(`news digest load failed: ${failed.message}`);

  const teams = new Map<string, Set<string>>();
  const add = (id: string, team: string | null) => {
    if (!team) return;
    if (!teams.has(id)) teams.set(id, new Set());
    teams.get(id)!.add(team);
  };
  for (const p of people.data ?? []) add(p.id as string, p.main_team_id as string | null);
  for (const r of [...(extra.data ?? []), ...(leads.data ?? [])]) {
    add(r.employee_id as string, r.team_id as string);
  }

  const stories = (news.data ?? [])
    .map((r) => ({
      title: r.title as string,
      teamIds: (r.team_ids as string[] | null) ?? [],
      relevance: (r.relevance as number | null) ?? 0,
      publishedAt: (r.published_at ?? r.received_at) as string,
    }))
    .filter((s) => !isStaleNews(s.publishedAt));

  const digests = newsDigests(
    (people.data ?? [])
      .filter((p) => p.access_level !== "SYSTEM")
      .map((p) => ({
        id: p.id as string,
        superAdmin: p.access_level === "SUPER_ADMIN",
        teamIds: [...(teams.get(p.id as string) ?? [])],
      })),
    stories,
  );
  await notify(
    db,
    "system",
    digests.map((d) => ({
      to: d.to,
      kind: "news_digest" as const,
      link: "/news?tab=news",
      params: { count: String(d.count), top: d.top.slice(0, 160) },
      tag: "news-digest",
    })),
  );
  return digests.length;
}
