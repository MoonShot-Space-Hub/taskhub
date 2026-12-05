import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { fileLink } from "@/server/storage";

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
  const link = await fileLink(createServiceClient(me.id), file.storage_path, {
    name: file.name,
    download,
  });
  if (!link) return new NextResponse(null, { status: 404 });

  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
