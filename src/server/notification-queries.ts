import "server-only";
import { createSessionClient } from "@/lib/supabase/server";

/** Bell reads go through the signed-in person's session (they only see their own). */

export type BellItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  createdAt: string;
  read: boolean;
};

export async function loadNotifications(limit = 60): Promise<BellItem[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((n) => ({
    id: n.id as string,
    kind: n.kind as string,
    title: n.title as string,
    body: n.body as string,
    link: n.link as string,
    createdAt: n.created_at as string,
    read: n.read_at !== null,
  }));
}

// Deliberately not wrapped in React's `cache()` (PR-09, 2026-12-03 — see
// src/lib/session.ts for the fix this mirrors): the result is per-person (my own
// unread count), and cache()'s memoization isn't reliably scoped to just one request
// on a Cloudflare Workers isolate serving more than one at once.
export async function loadBellCount(): Promise<number> {
  const supabase = await createSessionClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}
