import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { fileBucket } from "@/server/storage";

/**
 * GET ?part=…: one audio piece of a meeting recording, same origin, for "Download all"
 * and "Share" (the browser builds the zip itself — no work for the server). Only for
 * someone who may read the recording (RLS on meeting_recording_parts).
 */
export async function GET(request: NextRequest) {
  await getCurrentEmployee();
  const id = request.nextUrl.searchParams.get("part") ?? "";
  if (!z.string().uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meeting_recording_parts")
    .select("storage_path, mime")
    .eq("id", id)
    .maybeSingle<{ storage_path: string; mime: string }>();
  const bucket = fileBucket();
  const object = data && bucket ? await bucket.get(data.storage_path) : null;
  if (!data || !object) return new NextResponse(null, { status: 404 });
  return new NextResponse(object.body, {
    headers: {
      "Content-Type": data.mime,
      "Content-Length": String(object.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
