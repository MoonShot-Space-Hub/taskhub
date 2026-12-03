import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "./config";

/**
 * Supabase client acting as the signed-in person. Use it for READS: Row Level
 * Security decides what they may see. Never use it to write (golden rule 4).
 */
export async function createSessionClient() {
  assertSupabaseConfigured();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component (read-only cookies) — src/proxy.ts normally
          // persists a refreshed session on every request instead. On Cloudflare, where
          // proxy.ts doesn't run (see src/proxy.ts's own comment), this catch is reached
          // and the refresh is silently discarded here.
          //
          // PR-09 (AP-011) investigated how bad this actually is: this client still
          // refreshes an expired access token IN MEMORY for the current render as long
          // as the refresh-token cookie itself is still valid (Supabase's own client
          // handles that regardless of whether the result gets persisted) — so a
          // Server Component render should still succeed correctly, it just can't save
          // the new token back to the browser here. The practical effect on Cloudflare
          // is one extra Supabase Auth refresh call on each subsequent server-rendered
          // request until a server action or the browser's own client-side Supabase
          // instance (which does persist refreshes) catches up — not a sign-in failure
          // on its own. A genuine "please sign in again" still requires the refresh
          // token itself to also be expired/revoked, which is a real session end on
          // Vercel too, not something this gap causes. Not independently verified
          // against this exact @supabase/ssr version's internals or reproduced live;
          // treat this as a reasoned, documented read of the risk, not a closed case.
        }
      },
    },
  });
}
