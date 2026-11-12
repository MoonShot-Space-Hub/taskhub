import "server-only";
import { z } from "zod";
import {
  canAskAiAccess,
  canDecideAiAccess,
  canUseAi,
  hasAiByLevel,
  isAiAccessKind,
  type AiAccessKind,
} from "@/lib/ai-access";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { notify } from "./notify";

/**
 * AI access (Version 2.6): the Super Admin and the Admins use AI without asking; anyone
 * else asks the Super Admin, who says yes or no and can take it back. Nothing is deleted.
 */

export type AiAccessError = "notAllowed" | "notFound" | "alreadyAsked" | "alreadyHas" | "generic";
export type AiAccessResult = { ok: true } | { ok: false; error: AiAccessError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();
const LINK: Record<AiAccessKind, string> = { ai: "/assistant", reports: "/reports" };
/** Words for the alerts (English-only app). */
const LABEL: Record<AiAccessKind, string> = { ai: "the AI assistant", reports: "AI reports" };

function fail(what: string, message?: string): AiAccessResult {
  console.error(`AI access: could not ${what}:`, message);
  return { ok: false, error: "generic" };
}

/** Kinds this person was given and still has. */
async function grantedKinds(db: Db, employeeId: string): Promise<AiAccessKind[]> {
  const { data, error } = await db
    .from("ai_access")
    .select("kind")
    .eq("employee_id", employeeId)
    .eq("status", "approved");
  if (error) console.error("AI access: could not read grants:", error.message);
  return (data ?? []).map((r) => r.kind as string).filter(isAiAccessKind);
}

/** Server check before every AI call. Fails closed if the grants cannot be read. */
export async function aiAllowed(
  db: Db,
  actor: CurrentEmployee,
  kind: AiAccessKind,
): Promise<boolean> {
  if (!actor.active) return false;
  if (hasAiByLevel(actor)) return true;
  return canUseAi(actor, await grantedKinds(db, actor.id), kind);
}

export type MyAiAccess = {
  ai: boolean;
  reports: boolean;
  /** Kinds asked for and waiting for the Super Admin. */
  pending: AiAccessKind[];
  canAsk: boolean;
};

/** What the signed-in person may use, and what they are waiting for (read through RLS). */
export async function loadMyAiAccess(me: CurrentEmployee): Promise<MyAiAccess> {
  if (hasAiByLevel(me)) return { ai: me.active, reports: me.active, pending: [], canAsk: false };
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("ai_access")
    .select("kind, status")
    .eq("employee_id", me.id)
    .in("status", ["approved", "pending"]);
  const rows = (data ?? []).filter((r) => isAiAccessKind(r.kind));
  const granted = rows.filter((r) => r.status === "approved").map((r) => r.kind as AiAccessKind);
  return {
    ai: canUseAi(me, granted, "ai"),
    reports: canUseAi(me, granted, "reports"),
    pending: rows.filter((r) => r.status === "pending").map((r) => r.kind as AiAccessKind),
    canAsk: canAskAiAccess(me),
  };
}

async function superAdminIds(db: Db): Promise<string[]> {
  const { data } = await db
    .from("employees")
    .select("id")
    .eq("access_level", "SUPER_ADMIN")
    .eq("active", true);
  return (data ?? []).map((r) => r.id as string);
}

/** "Ask the Super Admin for AI" — one open request per kind. */
export async function requestAiAccess(
  actor: CurrentEmployee,
  kind: unknown,
  reason: unknown,
): Promise<AiAccessResult> {
  if (!isAiAccessKind(kind)) return { ok: false, error: "notFound" };
  if (!canAskAiAccess(actor)) return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  if (await aiAllowed(db, actor, kind)) return { ok: false, error: "alreadyHas" };
  const why = typeof reason === "string" ? reason.trim().slice(0, 500) : "";

  const { error } = await db.from("ai_access").insert({ employee_id: actor.id, kind, reason: why });
  if (error) {
    return error.code === "23505"
      ? { ok: false, error: "alreadyAsked" }
      : fail("ask", error.message);
  }
  await notify(
    db,
    actor.id,
    (await superAdminIds(db)).map((to) => ({
      to,
      kind: "ai_access_requested" as const,
      link: "/admin/ai",
      params: { from: actor.name, text: why, tool: LABEL[kind] },
      tag: `ai-access-${actor.id}-${kind}`,
    })),
  );
  return { ok: true };
}

/** Super Admin: yes (lasts until taken back) or no, with an optional note. */
export async function decideAiAccess(
  actor: CurrentEmployee,
  accessId: unknown,
  approve: boolean,
  note: unknown,
): Promise<AiAccessResult> {
  if (!canDecideAiAccess(actor)) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(accessId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const text = typeof note === "string" ? note.trim().slice(0, 500) : "";
  const { data, error } = await db
    .from("ai_access")
    .update({
      status: approve ? "approved" : "declined",
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
      decision_note: text,
    })
    .eq("id", accessId as string)
    .eq("status", "pending")
    .select("employee_id, kind");
  if (error) {
    if (error.code !== "23505") return fail("decide", error.message);
    // They were already given it another way: close the request so it leaves the list.
    await db
      .from("ai_access")
      .update({
        status: "declined",
        decided_by: actor.id,
        decided_at: new Date().toISOString(),
        decision_note: "Already allowed",
      })
      .eq("id", accessId as string)
      .eq("status", "pending");
    return { ok: true };
  }
  const row = data?.[0];
  if (!row || !isAiAccessKind(row.kind)) return { ok: false, error: "notFound" };
  await notify(db, actor.id, [
    {
      to: row.employee_id as string,
      kind: approve ? "ai_access_approved" : "ai_access_declined",
      link: LINK[row.kind],
      params: { from: actor.name, note: text, tool: LABEL[row.kind] },
    },
  ]);
  return { ok: true };
}

/** Super Admin gives AI to someone directly (no request needed). */
export async function grantAiAccess(
  actor: CurrentEmployee,
  employeeId: unknown,
  kind: unknown,
): Promise<AiAccessResult> {
  if (!canDecideAiAccess(actor)) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(employeeId).success || !isAiAccessKind(kind))
    return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: person } = await db
    .from("employees")
    .select("id, access_level, active, is_hidden")
    .eq("id", employeeId as string)
    .maybeSingle<{ id: string; access_level: string; active: boolean; is_hidden: boolean }>();
  if (!person || !person.active || person.is_hidden) return { ok: false, error: "notFound" };
  if (
    !canAskAiAccess({
      accessLevel: person.access_level as CurrentEmployee["accessLevel"],
      active: true,
    })
  )
    return { ok: false, error: "alreadyHas" };

  const now = new Date().toISOString();
  const decided = { status: "approved", decided_by: actor.id, decided_at: now };
  // An open request becomes the grant; otherwise a new approved row.
  const { data: pending } = await db
    .from("ai_access")
    .update(decided)
    .eq("employee_id", person.id)
    .eq("kind", kind)
    .eq("status", "pending")
    .select("id");
  if (!pending?.length) {
    const { error } = await db
      .from("ai_access")
      .insert({ employee_id: person.id, kind, ...decided, requested_at: now });
    if (error)
      return error.code === "23505"
        ? { ok: false, error: "alreadyHas" }
        : fail("give", error.message);
  }
  await notify(db, actor.id, [
    {
      to: person.id,
      kind: "ai_access_approved",
      link: LINK[kind],
      params: { from: actor.name, note: "", tool: LABEL[kind] },
    },
  ]);
  return { ok: true };
}

/** Super Admin takes AI back. */
export async function revokeAiAccess(
  actor: CurrentEmployee,
  accessId: unknown,
): Promise<AiAccessResult> {
  if (!canDecideAiAccess(actor)) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(accessId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("ai_access")
    .update({ status: "revoked", decided_by: actor.id, decided_at: new Date().toISOString() })
    .eq("id", accessId as string)
    .eq("status", "approved")
    .select("employee_id, kind");
  if (error) return fail("take back", error.message);
  const row = data?.[0];
  if (!row || !isAiAccessKind(row.kind)) return { ok: false, error: "notFound" };
  await notify(db, actor.id, [
    {
      to: row.employee_id as string,
      kind: "ai_access_revoked",
      link: LINK[row.kind],
      params: { from: actor.name, tool: LABEL[row.kind] },
    },
  ]);
  return { ok: true };
}

export type AiAccessRow = {
  id: string;
  employeeId: string;
  kind: AiAccessKind;
  status: "pending" | "approved";
  reason: string;
  requestedAt: string;
};

/** Super Admin screen: open requests and live grants (read through RLS). */
export async function loadAiAccessAdmin(me: CurrentEmployee): Promise<AiAccessRow[] | null> {
  if (!canDecideAiAccess(me)) return null;
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("ai_access")
    .select("id, employee_id, kind, status, reason, requested_at")
    .in("status", ["pending", "approved"])
    .order("requested_at", { ascending: false });
  if (error) console.error("AI access: could not list:", error.message);
  return (data ?? [])
    .filter((r) => isAiAccessKind(r.kind))
    .map((r) => ({
      id: r.id as string,
      employeeId: r.employee_id as string,
      kind: r.kind as AiAccessKind,
      status: r.status as "pending" | "approved",
      reason: (r.reason as string) ?? "",
      requestedAt: r.requested_at as string,
    }));
}
