import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/** Opens an SOP's PDF for someone allowed to read that SOP (Row Level Security). */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/sops/[id]/pdf">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const { data: sop } = await (
    await createSessionClient()
  )
    .from("sops")
    .select("pdf_path, pdf_name")
    .eq("id", id)
    .maybeSingle<{ pdf_path: string | null; pdf_name: string | null }>();
  if (!sop?.pdf_path) return new NextResponse(null, { status: 404 });
  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data } = await createServiceClient(me.id)
    .storage.from(CHAT_BUCKET)
    .createSignedUrl(
      sop.pdf_path,
      300,
      download ? { download: sop.pdf_name ?? "SOP.pdf" } : undefined,
    );
  if (!data) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
