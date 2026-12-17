/**
 * Zod-free Training helpers the Trainings screen uses in the browser, so it doesn't
 * download the validation library. trainings.ts re-exports everything here unchanged.
 */

export type TeamMember = {
  id: string;
  active: boolean;
  isHidden: boolean;
  mainTeamId: string;
  extraTeamIds: readonly string[];
};

/**
 * Whether a training's audience (its own departments, plus any individually added
 * people — owner, 2026-12-08: "add + button... i can select any employ hod manger
 * any one") reaches this person. No departments and no named people at all means
 * company-wide, same meaning `team_id is null` always had.
 */
export function inTrainingAudience(
  employeeId: string,
  members: TeamMember[],
  teamIds: readonly string[],
  peopleIds: readonly string[],
): boolean {
  if (teamIds.length === 0 && peopleIds.length === 0) return true;
  if (peopleIds.includes(employeeId)) return true;
  const person = members.find((p) => p.id === employeeId);
  return Boolean(
    person && teamIds.some((t) => person.mainTeamId === t || person.extraTeamIds.includes(t)),
  );
}

export type MyTrainingState = "done" | "late" | "dueToday" | "todo";

/** One person's state on an assigned training (India dates "YYYY-MM-DD"). */
export function myTrainingState(
  dueDate: string | null,
  completed: boolean,
  today: string,
): MyTrainingState {
  if (completed) return "done";
  if (dueDate && dueDate < today) return "late";
  if (dueDate === today) return "dueToday";
  return "todo";
}
