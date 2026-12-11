import "server-only";
import { z } from "zod";
import {
  ACCESS_LEVELS,
  canEditPerson,
  canManagePeople,
  canSetLevel,
  grantableLevels,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { MIN_PASSWORD_LENGTH, setLoginPassword } from "./login-accounts";

/** What the People form sends. Validated here, never trusted. */
export const personInput = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(1, "nameRequired").max(120),
  title: z.string().trim().max(60).default(""),
  phone: z.string().trim().max(20).default(""),
  email: z.email("invalidEmail").trim().toLowerCase(),
  employeeCode: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v || null),
  mainTeamId: z.uuid("teamRequired"),
  extraTeamIds: z.array(z.uuid()).max(20),
  leadTeamIds: z.array(z.uuid()).max(20),
  accessLevel: z.enum(ACCESS_LEVELS),
  reportsTo: z.uuid().nullable(),
  active: z.boolean(),
  notes: z.string().trim().max(1000),
  /** New sign-in password; empty = keep the current one. Required for new people. */
  password: z.string().max(72).default(""),
});
export type PersonInput = z.input<typeof personInput>;

export type PersonResult =
  | { ok: true; name: string; id: string }
  | {
      ok: false;
      error:
        | "notAllowed"
        | "invalidEmail"
        | "nameRequired"
        | "teamRequired"
        | "emailTaken"
        | "passwordTooShort"
        | "serverSetup"
        | "generic";
    };

/** A wrong or missing SUPABASE_SECRET_KEY shows up as an API-key / JWT error. */
function isKeyProblem(message: string | undefined) {
  return /api key|jwt|secret_key|unauthori[sz]ed|invalid.*key/i.test(message ?? "");
}

/**
 * Add or edit a person: zod → permissions.ts → service-role write with the actor's id
 * (the database checks the access level again and records who changed it).
 */
export async function savePerson(actor: CurrentEmployee, raw: PersonInput): Promise<PersonResult> {
  const parsed = personInput.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message;
    const known = ["invalidEmail", "nameRequired", "teamRequired"] as const;
    return { ok: false, error: known.find((k) => k === first) ?? "generic" };
  }
  const input = parsed.data;
  if (!canManagePeople(actor)) return { ok: false, error: "notAllowed" };
  const needsPassword = input.id === null || input.password !== "";
  if (needsPassword && input.password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: "passwordTooShort" };
  }

  let db: ReturnType<typeof createServiceClient>;
  try {
    db = createServiceClient(actor.id);
  } catch {
    return { ok: false, error: "serverSetup" };
  }

  let authUserId: string | null = null;
  if (input.id) {
    const { data: target, error: readError } = await db
      .from("employees")
      .select("id, access_level, auth_user_id")
      .eq("id", input.id)
      .maybeSingle<{
        id: string;
        access_level: (typeof ACCESS_LEVELS)[number];
        auth_user_id: string | null;
      }>();
    if (readError && isKeyProblem(readError.message)) return { ok: false, error: "serverSetup" };
    if (!target) return { ok: false, error: "generic" };
    authUserId = target.auth_user_id;
    const targetFacts = { accessLevel: target.access_level };
    if (!canEditPerson(actor, targetFacts)) return { ok: false, error: "notAllowed" };
    if (
      input.accessLevel !== target.access_level &&
      !canSetLevel(actor, targetFacts, input.accessLevel)
    ) {
      return { ok: false, error: "notAllowed" };
    }
    // Nobody switches themselves off or lowers their own access by accident.
    if (input.id === actor.id && (!input.active || input.accessLevel !== actor.accessLevel)) {
      return { ok: false, error: "notAllowed" };
    }
  } else if (!grantableLevels(actor).includes(input.accessLevel)) {
    return { ok: false, error: "notAllowed" };
  }

  const fields = {
    name: input.name,
    title: input.title,
    phone: input.phone,
    email: input.email,
    employee_code: input.employeeCode,
    main_team_id: input.mainTeamId,
    access_level: input.accessLevel,
    reports_to: input.reportsTo === input.id ? null : input.reportsTo,
    active: input.active,
    notes: input.notes,
    is_hidden: input.accessLevel === "SYSTEM",
  };

  const write = input.id
    ? db.from("employees").update(fields).eq("id", input.id).select("id").single<{ id: string }>()
    : db.from("employees").insert(fields).select("id").single<{ id: string }>();
  const { data, error } = await write;
  if (error || !data) {
    if (error?.code === "23505") return { ok: false, error: "emailTaken" };
    if (error?.code === "42501") return { ok: false, error: "notAllowed" };
    if (isKeyProblem(error?.message)) return { ok: false, error: "serverSetup" };
    console.error("Saving person failed:", error?.message);
    return { ok: false, error: "generic" };
  }

  if (needsPassword) {
    const result = await setLoginPassword(
      db,
      { id: data.id, email: input.email, authUserId },
      input.password,
      // Someone setting their own password via People keeps it; anyone else must change it.
      data.id !== actor.id,
    );
    if (!result.ok) {
      console.error("Setting the password failed:", result.error);
      return { ok: false, error: isKeyProblem(result.error) ? "serverSetup" : "generic" };
    }
  } else if (authUserId) {
    // Keep the sign-in email in step when an admin changes someone's email.
    await db.auth.admin.updateUserById(authUserId, { email: input.email, email_confirm: true });
  }

  const extras = input.extraTeamIds.filter((id) => id !== input.mainTeamId);
  const syncError =
    (await syncMemberships(db, "employee_teams", data.id, extras)) ??
    (await syncMemberships(db, "team_leads", data.id, input.leadTeamIds));
  if (syncError) return { ok: false, error: "generic" };

  return { ok: true, name: input.name, id: data.id };
}

/**
 * Makes the person's active rows in employee_teams / team_leads match `teamIds`.
 * Rows are never deleted: removing sets removed_at, re-adding clears it.
 */
async function syncMemberships(
  db: ReturnType<typeof createServiceClient>,
  table: "employee_teams" | "team_leads",
  employeeId: string,
  teamIds: string[],
): Promise<string | null> {
  const { data: current, error } = await db
    .from(table)
    .select("team_id")
    .eq("employee_id", employeeId)
    .is("removed_at", null);
  if (error) return error.message;

  const active = (current ?? []).map((r) => r.team_id as string);
  const toRemove = active.filter((id) => !teamIds.includes(id));

  if (teamIds.length > 0) {
    const { error: upsertError } = await db.from(table).upsert(
      teamIds.map((teamId) => ({ employee_id: employeeId, team_id: teamId, removed_at: null })),
      { onConflict: table === "employee_teams" ? "employee_id,team_id" : "team_id,employee_id" },
    );
    if (upsertError) return upsertError.message;
  }
  if (toRemove.length > 0) {
    const { error: removeError } = await db
      .from(table)
      .update({ removed_at: new Date().toISOString() })
      .eq("employee_id", employeeId)
      .in("team_id", toRemove);
    if (removeError) return removeError.message;
  }
  return null;
}
