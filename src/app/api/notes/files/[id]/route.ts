import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Opens a file from My Notes. Row Level Security lets only the owner see the row;
 * then a link valid for 5 minutes is made (?download=1 saves it).
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/notes/files/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();

  const supabase = await createSessionClient();
  const { data: file } = await supabase
    .from("note_files")
    .select("name, storage_path")
    .eq("id", id)
    .maybeSingle<{ name: string; storage_path: string }>();
  if (!file) return new NextResponse(null, { status: 404 });

  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data, error } = await createServiceClient(me.id)
    .storage.from(CHAT_BUCKET)
    .createSignedUrl(file.storage_path, 300, download ? { download: file.name } : undefined);
  if (error || !data) return new NextResponse(null, { status: 404 });

  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
