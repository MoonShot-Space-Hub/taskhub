import "server-only";
import { z } from "zod";
import { canBeSwitchedTo, canSwitchAccount } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import type { DirectoryPerson, Team } from "./directory";

/**
 * Super Admin "switch view" (owner, 2026-11-24): act as another active, non-hidden
 * person, fully, until switching back. Every row made while switched shows the person
 * switched to, exactly as if they had done it themselves — the full record of who
 * switched to whom and when is impersonation_sessions, kept forever.
 */

export type ImpersonationResult =
  { ok: true } | { ok: false; error: "notAllowed" | "notFound" | "alreadySwitched" | "generic" };

const uuid = z.uuid();

export type ImpersonationStatus = {
  realId: string;
  realName: string;
  actingAs: { id: string; name: string } | null;
};

/** The real signed-in person, switch or not — for the banner and to end a switch. */
export async function loadImpersonationStatus(): Promise<ImpersonationStatus | null> {
  const supabase = await createSessionClient();
  const { data } = await supabase.rpc("my_impersonation_status").maybeSingle<{
    real_id: string;
    real_name: string;
    acting_as_id: string | null;
    acting_as_name: string | null;
  }>();
  if (!data) return null;
  return {
    realId: data.real_id,
    realName: data.real_name,
    actingAs: data.acting_as_id ? { id: data.acting_as_id, name: data.acting_as_name! } : null,
  };
}

/** Super Admin: start acting as someone else. Fails if already switched to anyone. */
export async function startImpersonation(
  actor: CurrentEmployee,
  rawTargetId: unknown,
): Promise<ImpersonationResult> {
  if (!canSwitchAccount(actor)) return { ok: false, error: "notAllowed" };
  const parsed = uuid.safeParse(rawTargetId);
  if (!parsed.success || parsed.data === actor.id) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: target } = await db
    .from("employees")
    .select("id, access_level, active, is_hidden")
    .eq("id", parsed.data)
    .maybeSingle<{ id: string; access_level: string; active: boolean; is_hidden: boolean }>();
  if (
    !target ||
    !canBeSwitchedTo({
      accessLevel: target.access_level as CurrentEmployee["accessLevel"],
      active: target.active,
      isHidden: target.is_hidden,
    })
  ) {
    return { ok: false, error: "notFound" };
  }
  const { error } = await db
    .from("impersonation_sessions")
    .insert({ super_admin_id: actor.id, acting_as_id: target.id });
  if (error) {
    return error.code === "23505" ? { ok: false, error: "alreadySwitched" } : fail(error.message);
  }
  return { ok: true };
}

/** End the real signed-in person's own active switch, if they have one. */
export async function endImpersonation(): Promise<ImpersonationResult> {
  const status = await loadImpersonationStatus();
  if (!status?.actingAs) return { ok: true };
  const db = createServiceClient(status.realId);
  const { error } = await db
    .from("impersonation_sessions")
    .update({ ended_at: new Date().toISOString() })
    .eq("super_admin_id", status.realId)
    .is("ended_at", null);
  return error ? fail(error.message) : { ok: true };
}

function fail(message?: string): ImpersonationResult {
  console.error("Switch view: could not switch:", message);
  return { ok: false, error: "generic" };
}

export type SwitchCandidate = {
  id: string;
  name: string;
  team: string;
  accessLevel: CurrentEmployee["accessLevel"];
  isHod: boolean;
};

/** Everyone the Super Admin may switch to, for the picker (shared by /admin/access and
 * the "Switch view" dialog on Home). */
export function switchCandidatesFrom(people: DirectoryPerson[], teams: Team[]): SwitchCandidate[] {
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  return people
    .filter((p) => canBeSwitchedTo(p))
    .map((p) => ({
      id: p.id,
      name: p.name,
      team: teamName(p.mainTeamId),
      accessLevel: p.accessLevel,
      isHod: p.leadTeamIds.length > 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
