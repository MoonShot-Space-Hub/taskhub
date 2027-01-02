import "server-only";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { canAddUpdates, canRemoveUpdate, UPDATE_KINDS, type UpdateItem } from "@/lib/updates";

/**
 * Updates → videos, data and marketing stats that HODs and the Super Admin add
 * (migration 9800). Read through the person's own session (RLS decides which teams'
 * items they see); written only here, after the permission check.
 */

const LIMIT = 200;

export async function loadUpdateItems(): Promise<UpdateItem[]> {
  const db = await createSessionClient();
  const { data, error } = await db
    .from("update_items")
    .select("id, kind, title, value, note, source, url, team_ids, created_by, created_at")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) {
    console.error("update_items load failed", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id as string,
    kind: r.kind as UpdateItem["kind"],
    title: r.title as string,
    value: r.value as string | null,
    note: r.note as string | null,
    source: r.source as string | null,
    url: r.url as string | null,
    teamIds: (r.team_ids as string[] | null) ?? [],
    createdBy: r.created_by as string,
    createdAt: r.created_at as string,
  }));
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const newItem = z
  .object({
    kind: z.enum(UPDATE_KINDS),
    title: z.string().trim().min(1).max(200),
    value: optional(40),
    note: optional(500),
    source: optional(120),
    url: optional(2000).refine((v) => v === null || /^https?:\/\/\S+$/i.test(v)),
    teamIds: z.array(z.uuid()).max(30),
  })
  .refine((v) => (v.kind === "video" ? v.url : v.value && v.source));

export type UpdateResult = { ok: true } | { ok: false; error: "notAllowed" | "check" | "generic" };

export async function addUpdateItem(me: CurrentEmployee, raw: unknown): Promise<UpdateResult> {
  if (!canAddUpdates(me)) return { ok: false, error: "notAllowed" };
  const parsed = newItem.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "check" };
  const { teamIds, ...item } = parsed.data;
  const db = createServiceClient(me.id);
  const wanted = [...new Set(teamIds)];
  if (wanted.length > 0) {
    // Only real, visible teams; a wrong id must never turn into "everyone".
    const { data } = await db.from("teams").select("id").in("id", wanted).eq("is_hidden", false);
    if ((data ?? []).length !== wanted.length) return { ok: false, error: "check" };
  }
  const { error } = await db
    .from("update_items")
    .insert({ ...item, team_ids: wanted, created_by: me.id });
  if (error) {
    console.error("update_items insert failed", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

/** Takes it off the page. The row stays (golden rule 3). */
export async function removeUpdateItem(me: CurrentEmployee, id: unknown): Promise<UpdateResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "check" };
  const db = createServiceClient(me.id);
  const { data } = await db
    .from("update_items")
    .select("created_by")
    .eq("id", parsed.data)
    .is("archived_at", null)
    .maybeSingle<{ created_by: string }>();
  if (!data || !canRemoveUpdate(me, data.created_by)) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("update_items")
    .update({ archived_at: new Date().toISOString(), archived_by: me.id })
    .eq("id", parsed.data);
  return error ? { ok: false, error: "generic" } : { ok: true };
}
