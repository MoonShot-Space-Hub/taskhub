/**
 * Writes an import plan to the database with a service-role Supabase client.
 * Shared by the admin screen (client carries the acting admin in x-actor-employee-id)
 * and `npm run import:team` (no actor: recorded as a manual change).
 * Never deletes or switches anyone off.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccessLevel } from "../permissions.ts";
import { resolveReportsTo, type ExistingPerson, type ImportPlan, type TeamRef } from "./plan.ts";

type EmployeeRow = {
  id: string;
  employee_code: string | null;
  name: string;
  email: string;
  access_level: AccessLevel;
  main_team_id: string;
  reports_to: string | null;
  notes: string;
  is_hidden: boolean;
};

export async function loadImportContext(
  db: SupabaseClient,
): Promise<{ teams: TeamRef[]; existing: ExistingPerson[] }> {
  const [teams, employees, extras, leads] = await Promise.all([
    db.from("teams").select("id, slug, name"),
    db
      .from("employees")
      .select(
        "id, employee_code, name, email, access_level, main_team_id, reports_to, notes, is_hidden",
      ),
    db.from("employee_teams").select("employee_id, team_id").is("removed_at", null),
    db.from("team_leads").select("employee_id, team_id").is("removed_at", null),
  ]);
  for (const result of [teams, employees, extras, leads]) {
    if (result.error) throw new Error(result.error.message);
  }

  const extraRows = (extras.data ?? []) as { employee_id: string; team_id: string }[];
  const leadRows = (leads.data ?? []) as { employee_id: string; team_id: string }[];

  return {
    teams: (teams.data ?? []) as TeamRef[],
    existing: ((employees.data ?? []) as EmployeeRow[]).map((e) => ({
      id: e.id,
      employeeCode: e.employee_code,
      name: e.name,
      email: e.email,
      accessLevel: e.access_level,
      mainTeamId: e.main_team_id,
      extraTeamIds: extraRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
      leadTeamIds: leadRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
      reportsTo: e.reports_to,
      notes: e.notes,
      isHidden: e.is_hidden,
    })),
  };
}

export type ApplyResult = {
  added: number;
  updated: number;
  failed: { line: number; message: string }[];
};

export async function applyImport(
  db: SupabaseClient,
  plan: ImportPlan,
  existing: ExistingPerson[],
): Promise<ApplyResult> {
  if (plan.errors.length > 0) {
    throw new Error("Fix the errors in the file before importing.");
  }
  const result: ApplyResult = { added: 0, updated: 0, failed: [] };
  const idByEmail = new Map(existing.map((p) => [p.email, p.id]));

  for (const p of plan.people) {
    if (p.action === "unchanged") continue;
    const fields = {
      employee_code: p.employeeCode,
      name: p.name,
      email: p.email,
      access_level: p.accessLevel,
      main_team_id: p.mainTeamId,
      notes: p.notes,
      is_hidden: p.isHidden,
    };

    const write = p.existingId
      ? db.from("employees").update(fields).eq("id", p.existingId).select("id").single()
      : db.from("employees").insert(fields).select("id").single();
    const { data, error } = await write;
    if (error || !data) {
      result.failed.push({ line: p.line, message: error?.message ?? "Could not save." });
      continue;
    }
    const id = (data as { id: string }).id;
    idByEmail.set(p.email, id);

    const before = existing.find((e) => e.id === id);
    const removedExtras = (before?.extraTeamIds ?? []).filter((t) => !p.extraTeamIds.includes(t));
    const steps = [];
    if (p.extraTeamIds.length > 0) {
      steps.push(
        db.from("employee_teams").upsert(
          p.extraTeamIds.map((teamId) => ({ employee_id: id, team_id: teamId, removed_at: null })),
          { onConflict: "employee_id,team_id" },
        ),
      );
    }
    if (removedExtras.length > 0) {
      steps.push(
        db
          .from("employee_teams")
          .update({ removed_at: new Date().toISOString() })
          .eq("employee_id", id)
          .in("team_id", removedExtras),
      );
    }
    if (p.makeLead) {
      steps.push(
        db
          .from("team_leads")
          .upsert(
            { team_id: p.mainTeamId, employee_id: id, removed_at: null },
            { onConflict: "team_id,employee_id" },
          ),
      );
    }
    for (const step of await Promise.all(steps)) {
      if (step.error) result.failed.push({ line: p.line, message: step.error.message });
    }

    if (p.existingId) result.updated += 1;
    else result.added += 1;
  }

  // Second pass: reports_to now that everyone exists.
  for (const p of plan.people) {
    if (!p.reportsToRef) continue;
    const email = resolveReportsTo(p.reportsToRef, plan.people, existing);
    const bossId = email ? idByEmail.get(email) : undefined;
    const id = idByEmail.get(p.email);
    if (!bossId || !id || bossId === id) continue;
    const current = existing.find((e) => e.id === id)?.reportsTo ?? null;
    if (current === bossId) continue;
    const { error } = await db.from("employees").update({ reports_to: bossId }).eq("id", id);
    if (error) result.failed.push({ line: p.line, message: error.message });
  }

  return result;
}
