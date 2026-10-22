import type { Person } from "./permissions";

/**
 * SOP library (owner, 2026-10-22). Read: own departments' SOPs + company-wide ones
 * (leaders read all) — enforced by can_read_sop_for() in the database. Write: the
 * department's HOD, HR Admins, Admins and the Super Admin; company-wide SOPs only by
 * HR Admins, Admins and the Super Admin.
 */
export function canEditSop(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (["SUPER_ADMIN", "FOUNDER", "ADMIN"].includes(actor.accessLevel)) return true;
  return teamId !== null && actor.leadTeamIds.includes(teamId);
}

/** Departments this person may add SOPs to (null = company-wide). */
export function sopTeamsFor(actor: Person, teamIds: string[]): (string | null)[] {
  return [null, ...teamIds].filter((id) => canEditSop(actor, id));
}

export const SOP_PDF_MAX_BYTES = 15 * 1024 * 1024;
