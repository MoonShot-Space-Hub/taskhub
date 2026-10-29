import type { Person } from "./permissions";

/**
 * Projects (AI Automation): Project → Tasks → Sub tasks (sub tasks are real tasks).
 * `projectsTeamId` comes from the app setting "projects_team". Mirrors
 * is_projects_member_for / can_see_projects_for in the database.
 */

/** Adds and changes projects, tasks and sub tasks: the projects team (incl. its HOD). */
export function isProjectsMember(actor: Person, projectsTeamId: string | null): boolean {
  return (
    actor.active &&
    projectsTeamId !== null &&
    (actor.teamIds.includes(projectsTeamId) || actor.leadTeamIds.includes(projectsTeamId))
  );
}

/** Sees projects: the team, plus Admins and Super Admins (read-only). Not the Manager. */
export function canSeeProjects(actor: Person, projectsTeamId: string | null): boolean {
  return (
    isProjectsMember(actor, projectsTeamId) ||
    (actor.active && ["FOUNDER", "SUPER_ADMIN"].includes(actor.accessLevel))
  );
}

/** NOD and next working day come from the work calendar (src/lib/workdays.ts). */
export { nextWorkingDay, workingDaysInclusive } from "./workdays";

type TaskStatusName = "not_started" | "in_progress" | "blocked" | "on_hold" | "done" | "cancelled";

/** Which task action gives this new status ("Not started" can't be chosen again). */
export function subTaskAction(
  from: TaskStatusName,
  to: TaskStatusName,
): "start" | "done" | "blocked" | "reopen" | "hold" | "cancel" | null {
  if (to === "done") return "done";
  if (to === "blocked") return "blocked";
  if (to === "on_hold") return "hold";
  if (to === "cancelled") return "cancel";
  if (to === "in_progress") return from === "not_started" ? "start" : "reopen";
  return null;
}
