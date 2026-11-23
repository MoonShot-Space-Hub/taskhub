import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CHAT_BUCKET } from "@/lib/chat-files";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/** Opens a training's PDF for someone allowed to read that training (Row Level Security). */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/trainings/[id]/pdf">,
) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const { data: training } = await (
    await createSessionClient()
  )
    .from("trainings")
    .select("pdf_path, pdf_name")
    .eq("id", id)
    .maybeSingle<{ pdf_path: string | null; pdf_name: string | null }>();
  if (!training?.pdf_path) return new NextResponse(null, { status: 404 });
  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data } = await createServiceClient(me.id)
    .storage.from(CHAT_BUCKET)
    .createSignedUrl(
      training.pdf_path,
      300,
      download ? { download: training.pdf_name ?? "Training.pdf" } : undefined,
    );
  if (!data) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
