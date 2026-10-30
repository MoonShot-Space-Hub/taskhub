/**
 * Docs (Version 1.6): who may read and change a page. Mirrors can_read_doc_for in the
 * database. A team page (teamId) is the team's; a company-wide page (null) is everyone's.
 */
import { hasCompanyView, type Person } from "./permissions.ts";

export function canReadDoc(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (teamId === null) return true;
  return (
    hasCompanyView(actor) || actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId)
  );
}

/**
 * Team pages: anyone in the team (and leaders). Company-wide pages: HR Admins, Admins,
 * the Manager and the Super Admin. Every save is kept as a version, so mistakes can be
 * undone.
 */
export function canEditDoc(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (teamId === null) {
    return ["SUPER_ADMIN", "FOUNDER", "MANAGER", "ADMIN"].includes(actor.accessLevel);
  }
  return canReadDoc(actor, teamId);
}
