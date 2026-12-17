import { NextResponse, type NextRequest } from "next/server";
import { connectorAllowed } from "@/server/research-news";

/**
 * Shared bits of the MV Research Lab connector's routes (Knowledge → News). Every
 * route needs `Authorization: Bearer RESEARCH_CONNECTOR_TOKEN`; nothing here is
 * reachable with a normal sign-in.
 */

const MAX_BODY_BYTES = 1_000_000;
const NO_STORE = { "Cache-Control": "no-store" };

export function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** null when allowed, else the 401 to send back. */
export function refuse(request: NextRequest) {
  return connectorAllowed(request.headers.get("authorization"))
    ? null
    : reply({ ok: false, error: "unauthorized" }, 401);
}

/** The JSON body, or a 400/413 response. */
export async function readJson(
  request: NextRequest,
): Promise<{ body: unknown } | { response: NextResponse }> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return { response: reply({ ok: false, error: "body too large" }, 413) };
  }
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { response: reply({ ok: false, error: "invalid JSON" }, 400) };
  }
}
