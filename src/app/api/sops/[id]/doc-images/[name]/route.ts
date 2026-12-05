import { NextResponse, type NextRequest } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { sopDocImagePath } from "@/server/sops";
import { createServiceClient } from "@/lib/supabase/admin";
import { fileLink } from "@/server/storage";

/** Shows a picture inserted anywhere in an SOP's document to someone allowed to read
 * that SOP (Row Level Security). */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/sops/[id]/doc-images/[name]">,
) {
  const { id, name } = await params;
  const path = await sopDocImagePath(id, name);
  if (!path) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const link = await fileLink(createServiceClient(me.id), path);
  if (!link) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
