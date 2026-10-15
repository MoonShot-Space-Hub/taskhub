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
          // Called from a Server Component (read-only cookies). The proxy refreshes sessions.
        }
      },
    },
  });
}
