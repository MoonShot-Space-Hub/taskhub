import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { fileLink } from "@/server/storage";
import { readTrainingSections } from "@/lib/trainings";

/** Shows a box's picture to someone allowed to read that training (Row Level Security). */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/trainings/[id]/steps/[n]/[m]">,
) {
  const { id, n, m } = await params;
  const sectionIndex = Number(n);
  const index = Number(m);
  if (
    !z.uuid().safeParse(id).success ||
    !Number.isInteger(sectionIndex) ||
    sectionIndex < 0 ||
    sectionIndex > 19 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 49
  )
    return new NextResponse(null, { status: 404 });
  const me = await getCurrentEmployee();
  const { data: training } = await (
    await createSessionClient()
  )
    .from("trainings")
    .select("steps")
    .eq("id", id)
    .maybeSingle<{ steps: unknown }>();
  const image = readTrainingSections(training?.steps)[sectionIndex]?.[index]?.image;
  if (!image || !image.startsWith(`trainings/${id}/steps/`))
    return new NextResponse(null, { status: 404 });
  const link = await fileLink(createServiceClient(me.id), image);
  if (!link) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL(link, request.url), {
    status: 302,
    headers: { "Cache-Control": "private, max-age=240" },
  });
}
