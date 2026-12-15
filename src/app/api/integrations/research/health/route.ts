import type { NextRequest } from "next/server";
import { refuse, reply } from "../shared";

/** The connector's "Test MV Connect connection": 200 when its token is right. */
export function GET(request: NextRequest) {
  return refuse(request) ?? reply({ ok: true });
}
