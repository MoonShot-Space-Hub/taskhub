import { NextResponse, type NextRequest } from "next/server";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { sopDocImagePath } from "@/server/sops";
import { createServiceClient } from "@/lib/supabase/admin";

/** Shows a picture inserted anywhere in an SOP's document to someone allowed to read
 * that SOP (Row Level Security). */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/api/sops/[id]/doc-images/[name]">,
) {
  const { id, name } = await params;
  const path = await sopDocImagePath(id, name);
  if (!path) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const { data } = await createServiceClient(me.id)
    .storage.from(CHAT_BUCKET)
    .createSignedUrl(path, 300);
  if (!data) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
