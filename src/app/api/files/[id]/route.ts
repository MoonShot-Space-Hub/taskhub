import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Opens a file someone may see. Row Level Security decides (can_see_file_for); then a
 * link valid for 5 minutes is made. People never get permanent storage links.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();

  const supabase = await createSessionClient();
  const { data: file } = await supabase
    .from("files")
    .select("id, name, provider, storage_path, archived_at")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      name: string;
      provider: string;
      storage_path: string | null;
      archived_at: string | null;
    }>();
  if (!file || file.provider !== "supabase" || !file.storage_path) {
    return new NextResponse(null, { status: 404 });
  }

  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data, error } = await createServiceClient(me.id)
    .storage.from(CHAT_BUCKET)
    .createSignedUrl(file.storage_path, 300, download ? { download: file.name } : undefined);
  if (error || !data) return new NextResponse(null, { status: 404 });

  // An installed app keeps an in-scope link inside its own window instead of opening a
  // real browser tab. `openFileInNewTab` (src/lib/open-file.ts) asks for the storage URL
  // itself here first, so it can open that already-external address directly.
  if (request.nextUrl.searchParams.get("resolve") === "1") {
    return NextResponse.json(
      { url: data.signedUrl },
      { headers: { "Cache-Control": "private, max-age=240" } },
    );
  }

  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
