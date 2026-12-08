import { z } from "zod";
import type { Person } from "./permissions";

/**
 * Trainings (owner, 2026-11-23): documents, not meetings — a free list of headed
 * cards (steps, pictures, whatever the AI & Automation team needs) with a PDF / link,
 * not one fixed template any more (owner, 2026-11-28: "don't keep a fixed rigid
 * structure... many times the structure change for the SOP as well as for the
 * training things" — the old problem/what-you-need/steps/mistakes/done-when columns
 * are now just the first cards a training happens to have, each with its own free
 * heading). Read like SOPs (can_read_sop_for in the database). Added, changed and
 * assigned only by the AI Automation team (app setting "tools_team": members and HOD)
 * and the Super Admin. Everyone completes their own; leaders see progress.
 */
export function canEditTraining(actor: Person, aiTeamId: string | null): boolean {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  return (
    aiTeamId !== null && (actor.teamIds.includes(aiTeamId) || actor.leadTeamIds.includes(aiTeamId))
  );
}

/**
 * Giving an existing training to a team or a person: everyone who may edit
 * trainings, plus the Manager — who may not write the training itself but may hand
 * one to a team directly (owner, 2026-11-26: "in the training, it should be like
 * for the managers, like assign this training to this team").
 */
export function canAssignTraining(actor: Person, aiTeamId: string | null): boolean {
  return canEditTraining(actor, aiTeamId) || (actor.active && actor.accessLevel === "MANAGER");
}

/**
 * Whose progress this person may see: "all" (trainers, Admins, Manager, HR Admins), the
 * departments they lead (HOD), or nobody (null).
 */
export function trainingProgressScope(
  actor: Person,
  aiTeamId: string | null,
): "all" | string[] | null {
  if (!actor.active) return null;
  if (canEditTraining(actor, aiTeamId)) return "all";
  if (["SUPER_ADMIN", "FOUNDER", "MANAGER", "ADMIN"].includes(actor.accessLevel)) return "all";
  return actor.leadTeamIds.length ? [...actor.leadTeamIds] : null;
}

export const TRAINING_PDF_MAX_BYTES = 15 * 1024 * 1024;
export const TRAINING_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const TRAINING_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const TRAINING_MAX_STEPS = 50;
export const TRAINING_MAX_SECTIONS = 20;

/**
 * One box: an optional free heading (the AI & Automation team's own label — "Title",
 * "Subtitle", "Description", anything), the text itself, and optionally a picture
 * (storage path).
 */
export const trainingStepSchema = z.object({
  heading: z.string().trim().max(200).default(""),
  text: z.string().trim().min(1, "stepEmpty").max(1000),
  image: z.string().max(500).nullable().default(null),
});
export type TrainingStep = z.infer<typeof trainingStepSchema>;

/**
 * A section: a group of boxes (owner, 2026-11-28: "there should be like another box,
 * title, subtitle, description... if I want to add a double title... I should have
 * that option. This will be of one section"). A training is a free list of sections,
 * each a free list of boxes — add, remove or reorder at either level.
 */
export const trainingSectionSchema = z.array(trainingStepSchema).min(1).max(TRAINING_MAX_STEPS);
export const trainingSectionsSchema = z.array(trainingSectionSchema).max(TRAINING_MAX_SECTIONS);
export type TrainingSection = TrainingStep[];

/** Sections saved in the database, cleaned (bad rows/boxes dropped, never throws). */
export function readTrainingSections(raw: unknown): TrainingSection[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((group) => {
    if (!Array.isArray(group)) return [];
    const steps = group.flatMap((r) => {
      const parsed = trainingStepSchema.safeParse(r);
      return parsed.success ? [parsed.data] : [];
    });
    return steps.length ? [steps] : [];
  });
}

/**
 * Old trainings had the steps as one text ("1. … 2. …"): each non-empty line becomes a
 * card, without its "1." / "-" in front, so the editor starts from cards.
 */
export function stepsFromText(text: string): TrainingStep[] {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^(\d+[.)]|[-*•])\s*/u, "")
        .trim(),
    )
    .filter(Boolean)
    .slice(0, TRAINING_MAX_STEPS)
    .map((text) => ({ heading: "", text: text.slice(0, 1000), image: null }));
}

// ---------------------------------------------------------------------------
// Who must do a training, and who finished
// ---------------------------------------------------------------------------

export type Assignment = {
  id: string;
  trainingId: string;
  teamId: string | null;
  employeeId: string | null;
  dueDate: string | null;
};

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

/**
 * Everyone a training is assigned to (a department means its active people, main or
 * extra team), with the earliest "finish by" date that applies to them.
 */
export function assigneesOf(
  assignments: Assignment[],
  people: TeamMember[],
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const add = (id: string, due: string | null) => {
    if (!out.has(id)) return void out.set(id, due);
    const before = out.get(id) ?? null;
    out.set(id, before === null ? due : due === null ? before : due < before ? due : before);
  };
  const live = people.filter((p) => p.active && !p.isHidden);
  for (const a of assignments) {
    if (a.employeeId) {
      if (live.some((p) => p.id === a.employeeId)) add(a.employeeId, a.dueDate);
    } else if (a.teamId) {
      for (const p of live) {
        if (p.mainTeamId === a.teamId || p.extraTeamIds.includes(a.teamId)) add(p.id, a.dueDate);
      }
    }
  }
  return out;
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

export type TeamProgress = {
  teamId: string;
  done: number;
  total: number;
  /** People not done yet (ids), A → Z by the caller. */
  pending: string[];
};

/**
 * Progress of one training per department (people counted in their main team), limited
 * to what this person may see.
 */
export function progressByTeam(
  assignees: Map<string, string | null>,
  completed: Set<string>,
  people: TeamMember[],
  scope: "all" | string[],
): TeamProgress[] {
  const byTeam = new Map<string, TeamProgress>();
  for (const id of assignees.keys()) {
    const person = people.find((p) => p.id === id);
    if (!person) continue;
    // An HOD sees people of the departments they lead, listed under that department.
    const teamId =
      scope === "all"
        ? person.mainTeamId
        : scope.includes(person.mainTeamId)
          ? person.mainTeamId
          : scope.find((t) => person.extraTeamIds.includes(t));
    if (!teamId) continue;
    const row = byTeam.get(teamId) ?? { teamId, done: 0, total: 0, pending: [] };
    row.total += 1;
    if (completed.has(id)) row.done += 1;
    else row.pending.push(id);
    byTeam.set(teamId, row);
  }
  return [...byTeam.values()];
}
