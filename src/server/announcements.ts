import "server-only";
import { z } from "zod";
import { canPostAnnouncement, isSuperAdmin } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Announcements (Version 2.10): the Super Admin and the people the Super Admin picks
 * (announcement_posters) may post in "All staff – announcements"; everyone else reads.
 */

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();

export type PosterResult =
  { ok: true } | { ok: false; error: "notAllowed" | "notFound" | "generic" };

async function isPicked(db: Db, employeeId: string): Promise<boolean> {
  const { data } = await db
    .from("announcement_posters")
    .select("id")
    .eq("employee_id", employeeId)
    .is("removed_at", null)
    .maybeSingle();
  return !!data;
}

/** May this person post in announcements? (Super Admin, or picked by the Super Admin.) */
export async function mayPostAnnouncement(db: Db, actor: CurrentEmployee): Promise<boolean> {
  if (canPostAnnouncement(actor, false)) return true;
  return actor.active && canPostAnnouncement(actor, await isPicked(db, actor.id));
}

/** Same check for screens (read through RLS). */
export async function canIPostAnnouncement(me: CurrentEmployee): Promise<boolean> {
  if (canPostAnnouncement(me, false)) return true;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("announcement_posters")
    .select("id")
    .eq("employee_id", me.id)
    .is("removed_at", null)
    .maybeSingle();
  return canPostAnnouncement(me, !!data);
}

/** The announcements chat, for the 📢 button. */
export async function announcementConversationId(): Promise<string | null> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("conversations")
    .select("id")
    .eq("kind", "announcement")
    .maybeSingle<{ id: string }>();
  return data?.id ?? null;
}

export type Poster = { id: string; employeeId: string; addedAt: string };

/** Super Admin screen: who may post now. */
export async function loadPosters(me: CurrentEmployee): Promise<Poster[] | null> {
  if (!isSuperAdmin(me)) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("announcement_posters")
    .select("id, employee_id, added_at")
    .is("removed_at", null)
    .order("added_at");
  return (data ?? []).map((r) => ({
    id: r.id as string,
    employeeId: r.employee_id as string,
    addedAt: r.added_at as string,
  }));
}

export async function addPoster(
  actor: CurrentEmployee,
  employeeId: unknown,
): Promise<PosterResult> {
  if (!isSuperAdmin(actor)) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(employeeId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: person } = await db
    .from("employees")
    .select("id")
    .eq("id", employeeId as string)
    .eq("active", true)
    .eq("is_hidden", false)
    .maybeSingle();
  if (!person) return { ok: false, error: "notFound" };
  const { error } = await db
    .from("announcement_posters")
    .insert({ employee_id: employeeId as string, added_by: actor.id });
  if (error && error.code !== "23505") {
    console.error("Could not add poster:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

export async function removePoster(
  actor: CurrentEmployee,
  posterId: unknown,
): Promise<PosterResult> {
  if (!isSuperAdmin(actor)) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(posterId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("announcement_posters")
    .update({ removed_at: new Date().toISOString(), removed_by: actor.id })
    .eq("id", posterId as string)
    .is("removed_at", null)
    .select("id");
  if (error) {
    console.error("Could not remove poster:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}
