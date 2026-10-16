import "server-only";
import { z } from "zod";
import { safeLink } from "@/lib/notifications";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";

/** Marking bell items read, and remembering which devices get phone alerts. */

const isUuid = (v: string) => z.uuid().safeParse(v).success;

/** Marks one of the person's own bell items read and returns where it points. */
export async function openNotification(actor: CurrentEmployee, id: string) {
  if (!isUuid(id)) return null;
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("notifications")
    .select("id, link, read_at")
    .eq("id", id)
    .eq("employee_id", actor.id)
    .maybeSingle<{ id: string; link: string; read_at: string | null }>();
  if (!data) return null;
  if (!data.read_at) {
    await db
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id)
      .is("read_at", null);
  }
  return safeLink(data.link);
}

export async function markAllNotificationsRead(actor: CurrentEmployee) {
  const db = createServiceClient(actor.id);
  await db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("employee_id", actor.id)
    .is("read_at", null);
}

export const deviceInput = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** Saves this browser/phone as one of the person's alert devices. */
export async function saveDevice(actor: CurrentEmployee, raw: unknown, userAgent: string) {
  const parsed = deviceInput.safeParse(raw);
  if (!parsed.success) return false;
  const db = createServiceClient(actor.id);
  // A shared phone moves to whoever turned alerts on last.
  const { error } = await db.from("push_subscriptions").upsert(
    {
      employee_id: actor.id,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      user_agent: userAgent.slice(0, 300),
    },
    { onConflict: "endpoint" },
  );
  if (error) console.error("Could not save alert device:", error.message);
  return !error;
}

/** Turns alerts off for one device (the only table where rows may be removed). */
export async function removeDevice(actor: CurrentEmployee, endpoint: string) {
  const db = createServiceClient(actor.id);
  await db.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("employee_id", actor.id);
}
