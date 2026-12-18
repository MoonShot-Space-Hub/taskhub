import { NextResponse, type NextRequest } from "next/server";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { statsPhotoFile } from "@/server/stats";
import { fileLink } from "@/server/storage";

/**
 * A photo sent with stats, opened from Home → Team Stats (owner, 2026-12-18, Ads). The
 * viewer may not be in the chat the photo went to, so the usual /api/files check would
 * refuse a Manager; this one asks instead whether they may see that team's stats
 * (statsPhotoFile). A link valid for 5 minutes, never a permanent one.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/stats/photos/[id]">,
) {
  const { id } = await params;
  const me = await getCurrentEmployee();
  const file = await statsPhotoFile(me, id);
  if (!file) return new NextResponse(null, { status: 404 });
  const link = await fileLink(createServiceClient(me.id), file.path, {
    name: file.name,
    download: request.nextUrl.searchParams.get("download") === "1",
  });
  if (!link) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
