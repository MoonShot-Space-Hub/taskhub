import { unstable_rethrow } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { loadMessagesPage } from "@/server/message-queries";

/**
 * The open chat's check for new messages (every second while it is on screen). A plain
 * GET, not a server action: server actions from one screen run one after another, so a
 * check in flight used to make "Send", reactions and "read" wait. Row Level Security
 * decides what comes back (only chats I am in).
 */
const LATEST_PAGE = 30;

export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/api/chats/[id]/latest">,
) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ messages: [], hasOlder: false, failed: true }, { status: 404 });
  }
  try {
    const page = await loadMessagesPage(id, null, LATEST_PAGE);
    return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    unstable_rethrow(error); // signed out → the usual redirect to sign-in
    return NextResponse.json({ messages: [], hasOlder: false, failed: true }, { status: 500 });
  }
}
