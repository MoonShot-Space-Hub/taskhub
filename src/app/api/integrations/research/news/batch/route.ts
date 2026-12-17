import type { NextRequest } from "next/server";
import { newsWriteContext, saveResearchNews } from "@/server/research-news";
import { readJson, refuse, reply } from "../../shared";

const MAX_ITEMS = 25;

/**
 * Many stories at once: `{"items":[...]}` → `{"results":[{external_id, id, ok}]}`.
 * Each item is created or updated on its own; one bad item never blocks the rest,
 * and only items answered `ok` with an `id` count as delivered on the connector side.
 */
export async function POST(request: NextRequest) {
  const denied = refuse(request);
  if (denied) return denied;
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const items = (read.body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    return reply({ ok: false, error: `items must be a list of 1-${MAX_ITEMS}` }, 400);
  }
  const ctx = await newsWriteContext();
  if (!ctx) return reply({ ok: false, error: "database error" }, 500);
  const results = [];
  for (const item of items) {
    const ext =
      item &&
      typeof item === "object" &&
      typeof (item as { external_id?: unknown }).external_id === "string"
        ? (item as { external_id: string }).external_id
        : null;
    const r = await saveResearchNews(item, "upsert", ctx);
    results.push(
      r.ok
        ? { external_id: r.id, id: r.id, ok: true }
        : { external_id: ext, ok: false, error: r.error },
    );
  }
  return reply({ results });
}
