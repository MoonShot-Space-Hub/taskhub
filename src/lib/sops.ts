import type { Person } from "./permissions";

/**
 * SOP library (owner, 2026-10-22). Read: own departments' SOPs + company-wide ones
 * (leaders read all) — enforced by can_read_sop_for() in the database. Write: only the
 * AI Automation team (app setting "tools_team": members and HOD) and the Super Admin —
 * every department's SOP, company-wide ones included (owner, 2026-11-28: "the AI
 * automation team uploads the training and the SOPs. Only the AI automation team can
 * edit it and remove it and delete it" — replacing the 2026-11-26 "everyone can add
 * sop" rule). Mirrors `canEditTraining` in `trainings.ts` exactly, on purpose: run by
 * the same team, the same way.
 */
export function canEditSop(actor: Person, aiTeamId: string | null): boolean {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  return (
    aiTeamId !== null && (actor.teamIds.includes(aiTeamId) || actor.leadTeamIds.includes(aiTeamId))
  );
}

/** Departments this person may add SOPs to (null = company-wide); none if they may not edit at all. */
export function sopTeamsFor(
  actor: Person,
  teamIds: string[],
  aiTeamId: string | null,
): (string | null)[] {
  return canEditSop(actor, aiTeamId) ? [null, ...teamIds] : [];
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
