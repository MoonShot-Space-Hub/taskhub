import { NextResponse, type NextRequest } from "next/server";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { docImagePath } from "@/server/trainings";
import { createServiceClient } from "@/lib/supabase/admin";

/** Shows a picture inserted anywhere in a training's document to someone allowed to
 * read that training (Row Level Security), same pattern as the old step pictures. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/api/trainings/[id]/doc-images/[name]">,
) {
  const { id, name } = await params;
  const path = await docImagePath(id, name);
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
