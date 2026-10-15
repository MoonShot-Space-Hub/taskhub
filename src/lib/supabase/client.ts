import { createBrowserClient } from "@supabase/ssr";
import { supabasePublishableKey, supabaseUrl } from "./config";

/** Browser Supabase client (signed-in person). Used for real-time updates and reads only. */
export function createBrowserSupabase() {
  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
