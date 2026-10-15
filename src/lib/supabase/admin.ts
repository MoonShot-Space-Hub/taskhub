import "server-only";
import { createClient } from "@supabase/supabase-js";
import { assertSupabaseConfigured, supabaseUrl } from "./config";

/**
 * Service-role Supabase client for WRITES, used only by server services after zod
 * validation and src/lib/permissions.ts checks. It bypasses Row Level Security, so
 * it always names the acting employee: the database writes history with it
 * (x-actor-employee-id) and refuses access levels the actor may not give.
 *
 * Pass `null` only for system work that has no person behind it (sign-in linking).
 */
export function createServiceClient(actorEmployeeId: string | null) {
  assertSupabaseConfigured();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("SUPABASE_SECRET_KEY is missing. Fill it in .env.local (never commit it).");
  }

  return createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: actorEmployeeId ? { "x-actor-employee-id": actorEmployeeId } : {},
    },
  });
}
