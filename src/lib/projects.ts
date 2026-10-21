import { addDays, weekday, workingDaysBetween } from "./dates";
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

/** Sees projects: the team, plus the Manager, Admins and the Super Admin (read-only). */
export function canSeeProjects(actor: Person, projectsTeamId: string | null): boolean {
  return (
    isProjectsMember(actor, projectsTeamId) ||
    (actor.active && ["MANAGER", "FOUNDER", "SUPER_ADMIN"].includes(actor.accessLevel))
  );
}

/** NOD: working days (Mon–Sat) from start date to end date, both counted. */
export function workingDaysInclusive(start: string | null, end: string | null): number | null {
  if (!start || !end || end < start) return null;
  return (weekday(start) === 0 ? 0 : 1) + workingDaysBetween(start, end);
}

/** First working day on or after the date (Sundays move to Monday). */
export function nextWorkingDay(date: string): string {
  return weekday(date) === 0 ? addDays(date, 1) : date;
}
