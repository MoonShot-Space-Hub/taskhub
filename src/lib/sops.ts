import type { Person } from "./permissions";

/**
 * SOP library (owner, 2026-10-22). Read: own departments' SOPs + company-wide ones
 * (leaders read all) — enforced by can_read_sop_for() in the database. Write: anyone
 * on the department's own team (not just its HOD), HR Admins, Admins and the Super
 * Admin (owner, 2026-11-26: "let sop add anything everyone one can add sop" — every
 * team member can now add one for their own team); company-wide SOPs stay HR Admin /
 * Admin / Super Admin only, since those apply to everyone.
 */
export function canEditSop(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (["SUPER_ADMIN", "FOUNDER", "ADMIN"].includes(actor.accessLevel)) return true;
  return teamId !== null && (actor.leadTeamIds.includes(teamId) || actor.teamIds.includes(teamId));
}

/** Departments this person may add SOPs to (null = company-wide). */
export function sopTeamsFor(actor: Person, teamIds: string[]): (string | null)[] {
  return [null, ...teamIds].filter((id) => canEditSop(actor, id));
}

export const SOP_PDF_MAX_BYTES = 15 * 1024 * 1024;

/**
 * SOP visibility floor (owner, 2026-11-24): whoever can edit an SOP may narrow a
 * sensitive one further, on top of today's department rule. Null = no floor (today's
 * behaviour). Enforced in the database (the "Read SOPs" RLS policy); whoever may edit
 * the SOP always reads it too, even below the floor.
 */
export const SOP_VISIBILITY_FLOORS = ["HOD", "MANAGER", "ADMIN"] as const;
export type SopVisibilityFloor = (typeof SOP_VISIBILITY_FLOORS)[number];
