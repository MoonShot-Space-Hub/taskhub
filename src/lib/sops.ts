import { z } from "zod";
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
/** SOPs never had pictures before the free-document editor (2026-12-04) — now one
 * document can hold any number, inserted anywhere, same size/type rule as Trainings. */
export const SOP_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SOP_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/**
 * An SOP's own content: a free list of sections, each a free list of boxes (heading +
 * text) the AI & Automation team fully controls — no fixed template (owner,
 * 2026-11-28: "don't keep a fixed rigid structure... there should be like another
 * box, title, subtitle, description... if I want to add a double title... I should
 * have that option. This will be of one section"). A heading is optional text, not a
 * fixed label; add, remove or reorder boxes within a section, and sections
 * themselves. Mirrors `trainingStepSchema`/`trainingSectionSchema` in `trainings.ts`
 * (minus the picture, which SOPs never had).
 */
export const MAX_SOP_SECTIONS = 50;
export const MAX_SOP_GROUPS = 20;
export const sopSectionSchema = z.object({
  heading: z.string().trim().max(200).default(""),
  text: z.string().trim().min(1, "sectionEmpty").max(2000),
});
export type SopSection = z.infer<typeof sopSectionSchema>;
export const sopGroupSchema = z.array(sopSectionSchema).min(1).max(MAX_SOP_SECTIONS);
export const sopGroupsSchema = z.array(sopGroupSchema).max(MAX_SOP_GROUPS);
export type SopGroup = SopSection[];

/** Sections saved in the database, cleaned (bad rows/boxes dropped, never throws). */
export function readSopGroups(raw: unknown): SopGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((group) => {
    if (!Array.isArray(group)) return [];
    const boxes = group.flatMap((r) => {
      const parsed = sopSectionSchema.safeParse(r);
      return parsed.success ? [parsed.data] : [];
    });
    return boxes.length ? [boxes] : [];
  });
}

/**
 * SOP visibility floor (owner, 2026-11-24): whoever can edit an SOP may narrow a
 * sensitive one further, on top of today's department rule. Null = no floor (today's
 * behaviour). Enforced in the database (the "Read SOPs" RLS policy); whoever may edit
 * the SOP always reads it too, even below the floor.
 */
export const SOP_VISIBILITY_FLOORS = ["HOD", "MANAGER", "ADMIN"] as const;
export type SopVisibilityFloor = (typeof SOP_VISIBILITY_FLOORS)[number];
