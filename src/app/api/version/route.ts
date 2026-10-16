import { NextResponse } from "next/server";

/** Which version of the app is live (open phones compare it to show "New version"). */
export function GET() {
  return NextResponse.json(
    { id: process.env.NEXT_PUBLIC_BUILD_ID ?? "dev" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
