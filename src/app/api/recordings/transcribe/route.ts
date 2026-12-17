import { NextResponse, type NextRequest } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { transcribeMyPart } from "@/server/recordings";

/**
 * POST { partId }: the phone asks for a just-uploaded meeting piece to be transcribed
 * now. A plain request rather than a server action, because server actions from one
 * page run one at a time and this one takes several seconds. The 5-minute timer
 * retries anything this misses.
 */
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const me = await getCurrentEmployee();
  const body = (await request.json().catch(() => null)) as { partId?: unknown } | null;
  const partId = typeof body?.partId === "string" ? body.partId : "";
  const result = await transcribeMyPart(me, partId);
  return NextResponse.json(result, {
    status: result.ok ? 200 : 404,
    headers: { "Cache-Control": "no-store" },
  });
}
