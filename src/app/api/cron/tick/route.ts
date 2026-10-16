import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runTick } from "@/server/jobs";

/**
 * Called every 5 minutes by Supabase pg_cron (see migration 1100) with
 * "Authorization: Bearer <CRON_SECRET>". Sends reminders, "meeting in 10 minutes",
 * the 9:30 morning list and the 6 pm check-in. Safe to call twice.
 */
export const maxDuration = 60;

function allowed(request: NextRequest) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

async function handle(request: NextRequest) {
  if (!allowed(request)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const report = await runTick();
  return NextResponse.json({ ok: true, ...report }, { headers: { "Cache-Control": "no-store" } });
}

export const POST = handle;
export const GET = handle;
