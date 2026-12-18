import { NextResponse, type NextRequest } from "next/server";
import { transcriptState } from "@/lib/recordings";
import { getCurrentEmployee } from "@/lib/session";
import { loadRecordingStatus } from "@/server/recordings";

/** GET ?id=…: is the transcript ready yet? Polled by the open recording page. */
export async function GET(request: NextRequest) {
  await getCurrentEmployee();
  const statuses = await loadRecordingStatus(request.nextUrl.searchParams.get("id") ?? "");
  if (!statuses) return NextResponse.json({ ok: false }, { status: 404 });
  return NextResponse.json(
    { ok: true, state: transcriptState(statuses.map((status) => ({ status }))) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
