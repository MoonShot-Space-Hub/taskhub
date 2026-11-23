import type { Person } from "./permissions";

/**
 * Trainings (owner, 2026-11-23): documents, not meetings — the problem it solves, the
 * steps to follow, and a PDF / link. Read like SOPs (can_read_sop_for in the database).
 * Added and changed only by the AI Automation team (app setting "tools_team": its
 * members and HOD) and the Super Admin.
 */
export function canEditTraining(actor: Person, aiTeamId: string | null): boolean {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  return (
    aiTeamId !== null && (actor.teamIds.includes(aiTeamId) || actor.leadTeamIds.includes(aiTeamId))
  );
}

export const TRAINING_PDF_MAX_BYTES = 15 * 1024 * 1024;
