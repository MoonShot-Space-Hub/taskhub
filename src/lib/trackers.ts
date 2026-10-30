/**
 * Team trackers (Version 1.7): Content, Sales leads, Student support… Each tracker has
 * stages (board columns) and boxes (fields). Pure helpers: the shapes, who may use or set
 * up a tracker (mirrors can_use_tracker_for in the database), and checking box values.
 */
import { z } from "zod";
import { hasCompanyView, type Person } from "./permissions.ts";

export const FIELD_TYPES = ["text", "number", "money", "date", "choice", "link", "phone"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

const key = z.string().regex(/^[a-z0-9_]{1,40}$/);

export const stageSchema = z.object({
  key,
  label: z.string().trim().min(1).max(40),
  /** A final column: "won" (done / converted / solved) or "lost" (not interested). */
  end: z.enum(["won", "lost"]).nullable().optional(),
});
export type TrackerStage = z.infer<typeof stageSchema>;

export const fieldSchema = z.object({
  key,
  label: z.string().trim().min(1).max(40),
  type: z.enum(FIELD_TYPES),
  options: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
});
export type TrackerField = z.infer<typeof fieldSchema>;

export const stagesSchema = z.array(stageSchema).min(2).max(20);
export const fieldsSchema = z.array(fieldSchema).max(20);

export type Tracker = {
  id: string;
  slug: string;
  teamId: string;
  name: string;
  itemLabel: string;
  stages: TrackerStage[];
  fields: TrackerField[];
};

export type TrackerItem = {
  id: string;
  number: number;
  title: string;
  stage: string;
  ownerId: string | null;
  dueDate: string | null;
  values: Record<string, string | number>;
  createdAt: string;
  updatedAt: string;
};

/** Uses a team's trackers: its members and HOD, and everyone with the company view. */
export function canUseTracker(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  return (
    hasCompanyView(actor) || actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId)
  );
}

/** Changes a tracker's stages and boxes: the team's HOD, the Manager and the Admins. */
export function canSetUpTracker(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  return (
    ["SUPER_ADMIN", "FOUNDER", "MANAGER"].includes(actor.accessLevel) ||
    actor.leadTeamIds.includes(teamId)
  );
}

/** Open items: not in a final ("won" / "lost") column. */
export function isOpenStage(tracker: Pick<Tracker, "stages">, stage: string): boolean {
  return !tracker.stages.find((s) => s.key === stage)?.end;
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cleans the box values typed in the form: unknown boxes are dropped, empty ones left
 * out, numbers become numbers, choices must be one of the options, links must start with
 * http(s)://. Returns the first problem's box key when something is wrong.
 */
export function cleanValues(
  fields: TrackerField[],
  raw: Record<string, unknown>,
): { ok: true; values: Record<string, string | number> } | { ok: false; field: string } {
  const values: Record<string, string | number> = {};
  for (const field of fields) {
    const given = raw[field.key];
    if (given === undefined || given === null) continue;
    const text = String(given).trim();
    if (!text) continue;
    switch (field.type) {
      case "number":
      case "money": {
        const n = Number(text.replace(/[,₹\s]/g, ""));
        if (!Number.isFinite(n) || Math.abs(n) > 1e12) return { ok: false, field: field.key };
        values[field.key] = n;
        break;
      }
      case "date":
        if (!isoDate.test(text)) return { ok: false, field: field.key };
        values[field.key] = text;
        break;
      case "choice":
        if (!(field.options ?? []).includes(text)) return { ok: false, field: field.key };
        values[field.key] = text;
        break;
      case "link":
        if (!/^https?:\/\/\S+$/i.test(text) || text.length > 500) {
          return { ok: false, field: field.key };
        }
        values[field.key] = text;
        break;
      case "phone":
        if (text.length > 80) return { ok: false, field: field.key };
        values[field.key] = text;
        break;
      default:
        values[field.key] = text.slice(0, 2000);
    }
  }
  return { ok: true, values };
}

/** A short key from a label ("Next follow-up" → "next_follow_up"), unique among `taken`. */
export function keyFromLabel(label: string, taken: string[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30) || "box";
  let candidate = base;
  for (let i = 2; taken.includes(candidate); i++) candidate = `${base}_${i}`;
  return candidate;
}
