import type { NextRequest } from "next/server";
import { newsWriteContext, saveResearchNews } from "@/server/research-news";
import { readJson, refuse, reply } from "../shared";

/** Create one story; 409 when its external_id is already here (the connector then updates). */
export async function POST(request: NextRequest) {
  const denied = refuse(request);
  if (denied) return denied;
  const read = await readJson(request);
  if ("response" in read) return read.response;
  const ctx = await newsWriteContext();
  if (!ctx) return reply({ ok: false, error: "database error" }, 500);
  const r = await saveResearchNews(read.body, "create", ctx);
  return r.ok
    ? reply({ ok: true, id: r.id, external_id: r.id }, 201)
    : reply({ ok: false, error: r.error }, r.status);
}
