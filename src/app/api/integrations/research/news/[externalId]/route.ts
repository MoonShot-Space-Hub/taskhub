import type { NextRequest } from "next/server";
import { newsWriteContext, researchNewsExists, saveResearchNews } from "@/server/research-news";
import { readJson, refuse, reply } from "../../shared";

type Ctx = { params: Promise<{ externalId: string }> };

/** Is this story here? 200 with its id, or 404. */
export async function GET(request: NextRequest, { params }: Ctx) {
  const denied = refuse(request);
  if (denied) return denied;
  const { externalId } = await params;
  const found = await researchNewsExists(externalId);
  if (found === null) return reply({ ok: false, error: "database error" }, 500);
  return found
    ? reply({ ok: true, id: externalId, external_id: externalId })
    : reply({ ok: false, error: "not found" }, 404);
}

/** Replace an existing story's content (same external_id). */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const denied = refuse(request);
  if (denied) return denied;
  const { externalId } = await params;
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const ctx = await newsWriteContext();
  if (!ctx) return reply({ ok: false, error: "database error" }, 500);
  const r = await saveResearchNews(read.body, "update", ctx, externalId);
  return r.ok
    ? reply({ ok: true, id: r.id, external_id: r.id })
    : reply({ ok: false, error: r.error }, r.status);
}
