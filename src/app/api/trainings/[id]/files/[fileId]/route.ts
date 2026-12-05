import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ATTACHMENT_BUCKET } from "@/lib/attachments";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { fileLink } from "@/server/storage";

/**
 * Opens one new-style attachment of a training someone may read — Row Level Security
 * on `training_attachments` decides (it inherits the training's own department rule).
 * Mirrors `/api/files/[id]` (never a permanent link; `?resolve=1` hands back the
 * signed URL as JSON instead of redirecting, for `openFileInNewTab`'s Android fix).
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/trainings/[id]/files/[fileId]">,
) {
  const { id, fileId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(fileId).success) {
    return new NextResponse(null, { status: 404 });
  }
  const me = await getCurrentEmployee();
  const { data: file } = await (
    await createSessionClient()
  )
    .from("training_attachments")
    .select("storage_path, name, kind, archived_at")
    .eq("id", fileId)
    .eq("training_id", id)
    .maybeSingle<{
      storage_path: string | null;
      name: string | null;
      kind: string;
      archived_at: string | null;
    }>();
  if (!file || file.kind !== "file" || !file.storage_path || file.archived_at) {
    return new NextResponse(null, { status: 404 });
  }

  const download = request.nextUrl.searchParams.get("download") === "1";
  const link = await fileLink(createServiceClient(me.id), file.storage_path, {
    name: file.name,
    download,
    bucket: ATTACHMENT_BUCKET,
  });
  if (!link) return new NextResponse(null, { status: 404 });
  const url = new URL(link, request.url).toString();

  if (request.nextUrl.searchParams.get("resolve") === "1") {
    return NextResponse.json({ url }, { headers: { "Cache-Control": "private, max-age=240" } });
  }
  return NextResponse.redirect(url, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
