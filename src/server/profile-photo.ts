import "server-only";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fileExists, prepareUpload, type PreparedUpload } from "./storage";

/**
 * Personal profile photo ("DP"), like WhatsApp (owner, 2026-12-15). The browser shrinks
 * the picture, asks here for an upload slot under `profiles/<my id>/`, uploads it
 * straight to storage, then confirms with `setProfilePhoto`. Only the person themself
 * changes their own photo, and never while a Super Admin is only switched to view/act
 * as them. Removing clears the column; the stored file is kept.
 */

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export type PhotoResult = { ok: true } | { ok: false; error: "notAllowed" | "generic" };

const prepareInput = z.object({
  mime: z.enum(PHOTO_MIMES),
  size: z.number().int().positive().max(MAX_PHOTO_BYTES),
});

const EXT: Record<(typeof PHOTO_MIMES)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function mayChange(me: CurrentEmployee) {
  return me.active && !me.actingSuperAdmin;
}

/** An upload slot for my new photo. */
export async function prepareProfilePhoto(
  me: CurrentEmployee,
  raw: unknown,
): Promise<({ ok: true } & PreparedUpload) | { ok: false; error: "notAllowed" | "generic" }> {
  if (!mayChange(me)) return { ok: false, error: "notAllowed" };
  const input = prepareInput.safeParse(raw);
  if (!input.success) return { ok: false, error: "generic" };
  const path = `profiles/${me.id}/${crypto.randomUUID()}.${EXT[input.data.mime]}`;
  const prepared = await prepareUpload(createServiceClient(me.id), path, {
    maxBytes: MAX_PHOTO_BYTES,
    mime: input.data.mime,
  });
  return prepared ? { ok: true, ...prepared } : { ok: false, error: "generic" };
}

/** Use the photo I just uploaded (it must be mine and really stored). */
export async function setProfilePhoto(me: CurrentEmployee, rawPath: unknown): Promise<PhotoResult> {
  if (!mayChange(me)) return { ok: false, error: "notAllowed" };
  const path = z
    .string()
    .regex(/^profiles\/[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/)
    .safeParse(rawPath);
  if (!path.success || !path.data.startsWith(`profiles/${me.id}/`)) {
    return { ok: false, error: "notAllowed" };
  }
  const db = createServiceClient(me.id);
  if (!(await fileExists(db, path.data))) return { ok: false, error: "generic" };
  const { error } = await db
    .from("employees")
    .update({ photo_path: path.data, photo_updated_at: new Date().toISOString() })
    .eq("id", me.id);
  if (error) {
    console.error("profile photo save failed", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

/** Go back to the plain icon. The stored file is kept. */
export async function removeProfilePhoto(me: CurrentEmployee): Promise<PhotoResult> {
  if (!mayChange(me)) return { ok: false, error: "notAllowed" };
  const { error } = await createServiceClient(me.id)
    .from("employees")
    .update({ photo_path: null, photo_updated_at: new Date().toISOString() })
    .eq("id", me.id);
  return error ? { ok: false, error: "generic" } : { ok: true };
}

/** Where a person's photo is stored, or null (any signed-in person may look). */
export async function profilePhotoPath(employeeId: string): Promise<string | null> {
  const { data } = await createServiceClient(null)
    .from("employees")
    .select("photo_path")
    .eq("id", employeeId)
    .eq("active", true)
    .maybeSingle<{ photo_path: string | null }>();
  return data?.photo_path ?? null;
}
