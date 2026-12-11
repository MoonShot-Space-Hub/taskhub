import { NextResponse } from "next/server";
import { pushConfigured } from "@/lib/push";
import { createServiceClient } from "@/lib/supabase/admin";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/config";
import { waConfigured } from "@/lib/wati";

/**
 * Setup check for admins: says whether the server's Supabase settings work.
 * Never returns any key or data — only "ok" / "missing" / "not working".
 */
export async function GET() {
  const publicSettings =
    supabaseUrl.endsWith(".supabase.co") && supabasePublishableKey.startsWith("sb_")
      ? "ok"
      : "not working";

  let secretKey: "ok" | "missing" | "not working" = "missing";
  if (process.env.SUPABASE_SECRET_KEY) {
    try {
      const { error } = await createServiceClient(null)
        .from("teams")
        .select("id", { head: true, count: "exact" });
      secretKey = error ? "not working" : "ok";
    } catch {
      secretKey = "not working";
    }
  }

  const phoneAlerts = pushConfigured() ? "ok" : "missing";
  const whatsAppAlerts = waConfigured() ? "ok" : "missing";
  const timer = (process.env.CRON_SECRET ?? "").length >= 32 ? "ok" : "missing";

  return NextResponse.json(
    {
      publicSettings,
      secretKey,
      phoneAlerts,
      whatsAppAlerts,
      timer,
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
