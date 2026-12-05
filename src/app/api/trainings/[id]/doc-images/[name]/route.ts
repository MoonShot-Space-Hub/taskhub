import { NextResponse, type NextRequest } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { docImagePath } from "@/server/trainings";
import { createServiceClient } from "@/lib/supabase/admin";
import { fileLink } from "@/server/storage";

/** Shows a picture inserted anywhere in a training's document to someone allowed to
 * read that training (Row Level Security), same pattern as the old step pictures. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/trainings/[id]/doc-images/[name]">,
) {
  const { id, name } = await params;
  const path = await docImagePath(id, name);
  if (!path) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const link = await fileLink(createServiceClient(me.id), path);
  if (!link) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
