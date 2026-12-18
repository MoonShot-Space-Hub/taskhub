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
  // Range requests too, so the player can skip forward and back.
  const object =
    data && bucket ? await bucket.get(data.storage_path, { range: request.headers }) : null;
  if (!data || !object) return new NextResponse(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": data.mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  const range = object.range;
  if (range && request.headers.has("range")) {
    const offset =
      range.suffix !== undefined ? Math.max(0, object.size - range.suffix) : (range.offset ?? 0);
    const length =
      range.suffix !== undefined
        ? Math.min(range.suffix, object.size)
        : (range.length ?? object.size - offset);
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new NextResponse(object.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(object.size));
  return new NextResponse(object.body, { headers });
}
