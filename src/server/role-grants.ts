import "server-only";
import { z } from "zod";
import {
  SWITCHABLE_LEVELS,
  canBeGrantedRoles,
  canGrantRoles,
  type AccessLevel,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * A person's extra, switchable access levels, given by the Super Admin (owner,
 * 2026-11-25). They always keep their own stored access level too — this is only
 * the ADDITIONAL ones they may switch themselves into from Home.
 */
export async function loadRoleGrants(employeeId: string): Promise<AccessLevel[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("role_grants")
    .select("access_level")
    .eq("employee_id", employeeId)
    .is("removed_at", null);
  return (data ?? []).map((r) => r.access_level as AccessLevel);
}

/** Every active role_grants row, by person — Super Admin only reads more than their
 * own (see the table's Row Level Security policy). For the Admin → Members screen. */
export async function loadAllRoleGrants(): Promise<Record<string, AccessLevel[]>> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("role_grants")
    .select("employee_id, access_level")
    .is("removed_at", null);
  const byPerson: Record<string, AccessLevel[]> = {};
  for (const row of data ?? []) {
    const id = row.employee_id as string;
    (byPerson[id] ??= []).push(row.access_level as AccessLevel);
  }
  return byPerson;
}

export type SetRoleGrantsResult = { ok: true } | { ok: false; error: "notAllowed" | "generic" };

/** Super Admin only: makes a person's active role_grants rows match `levels` exactly. */
export async function setRoleGrants(
  actor: CurrentEmployee,
  targetId: string,
  rawLevels: unknown,
): Promise<SetRoleGrantsResult> {
  const parsed = z
    .array(z.enum(SWITCHABLE_LEVELS as [AccessLevel, ...AccessLevel[]]))
    .safeParse(rawLevels);
  if (!parsed.success) return { ok: false, error: "generic" };
  if (!canGrantRoles(actor)) return { ok: false, error: "notAllowed" };

  const db = createServiceClient(actor.id);
  const { data: target } = await db
    .from("employees")
    .select("id, access_level, active, is_hidden")
    .eq("id", targetId)
    .maybeSingle<{ id: string; access_level: AccessLevel; active: boolean; is_hidden: boolean }>();
  if (
    !target ||
    !canBeGrantedRoles({
      accessLevel: target.access_level,
      active: target.active,
      isHidden: target.is_hidden,
    })
  ) {
    return { ok: false, error: "notAllowed" };
  }

  const levels = [...new Set(parsed.data)];
  const { data: current, error: readError } = await db
    .from("role_grants")
    .select("access_level")
    .eq("employee_id", targetId)
    .is("removed_at", null);
  if (readError) return { ok: false, error: "generic" };

  const active = (current ?? []).map((r) => r.access_level as AccessLevel);
  const toRemove = active.filter((level) => !levels.includes(level));
  const toAdd = levels.filter((level) => !active.includes(level));

  if (toAdd.length > 0) {
    const { error } = await db.from("role_grants").insert(
      toAdd.map((level) => ({
        employee_id: targetId,
        access_level: level,
        granted_by: actor.id,
      })),
    );
    if (error) return { ok: false, error: "generic" };
  }
  if (toRemove.length > 0) {
    const { error } = await db
      .from("role_grants")
      .update({ removed_at: new Date().toISOString() })
      .eq("employee_id", targetId)
      .in("access_level", toRemove)
      .is("removed_at", null);
    if (error) return { ok: false, error: "generic" };
  }
  return { ok: true };
}

export type SwitchRoleResult = { ok: true } | { ok: false; error: "notAllowed" | "generic" };

/** The person switches themselves into one of their own granted levels. */
export async function switchMyAccessLevel(level: AccessLevel): Promise<SwitchRoleResult> {
  const supabase = await createSessionClient();
  const { error } = await supabase.rpc("switch_my_access_level", { p_level: level });
  if (!error) return { ok: true };
  return { ok: false, error: error.code === "42501" ? "notAllowed" : "generic" };
}
