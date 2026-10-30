import { hasCompanyView, type Person } from "./permissions";

/**
 * Projects for every team (Version 1.4, owner 2026-10-30): Project → Tasks → Sub tasks
 * (sub tasks are real tasks). Each project belongs to a team (projects.team_id).
 * Mirrors can_see_project_for in the database. `projectsTeamId` (app setting
 * "projects_team", AI Automation) is the team that used Projects first: its members keep
 * editing their own team's projects as before.
 */

/** Member (main / extra) or HOD of the "projects_team" (AI Automation). */
export function isProjectsMember(actor: Person, projectsTeamId: string | null): boolean {
  return (
    actor.active &&
    projectsTeamId !== null &&
    (actor.teamIds.includes(projectsTeamId) || actor.leadTeamIds.includes(projectsTeamId))
  );
}

/** The Projects tab: everyone active (they see their own teams' projects). */
export function canSeeProjects(actor: Person): boolean {
  return actor.active;
}

/** Sees one team's projects: company view, or a member / HOD of that team. */
export function canSeeProject(actor: Person, teamId: string | null): boolean {
  if (!actor.active || !teamId) return false;
  return (
    hasCompanyView(actor) || actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId)
  );
}

/**
 * Creates and changes a team's projects: the Super Admin, Admins, the Manager and that
 * team's HOD — and, as before, the AI Automation team for its own projects.
 */
export function canEditProject(
  actor: Person,
  teamId: string | null,
  projectsTeamId: string | null,
): boolean {
  if (!actor.active || !teamId) return false;
  if (["SUPER_ADMIN", "FOUNDER", "MANAGER"].includes(actor.accessLevel)) return true;
  if (actor.leadTeamIds.includes(teamId)) return true;
  return teamId === projectsTeamId && isProjectsMember(actor, projectsTeamId);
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
