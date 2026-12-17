import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { profilePhotoPath } from "@/server/profile-photo";
import { fileLink } from "@/server/storage";

/**
 * A person's profile photo, for anyone signed in (colleagues see each other's photo,
 * like WhatsApp contacts). Sends a short-lived storage link; 404 when there is none
 * (the avatar then shows its usual icon). `?v=` in the address changes with every new
 * photo, so the browser may keep this answer for a few minutes.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/people/[id]/photo">,
) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  await getCurrentEmployee();
  const path = await profilePhotoPath(id);
  if (!path) return new NextResponse(null, { status: 404 });
  const link = await fileLink(createServiceClient(null), path);
  if (!link) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
