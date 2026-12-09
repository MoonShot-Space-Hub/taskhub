/**
 * MV Stats (reporting templates) — Part 1 of the roadmap: the per-team, HOD-configurable
 * reporting template and its version history. Pure helpers: the shapes, who may read,
 * manage or submit against a team's template (mirrors can_see_stats_template_for /
 * can_manage_stats_template_for in the database). A later PR adds the actual daily
 * submissions (Messages → Submit Stats), the Employee/HOD Home sections and the
 * management/analytics rollups — this file only covers the template itself.
 */
import { z } from "zod";
import { hasCompanyView, type Person } from "./permissions.ts";

export const STATS_FIELD_TYPES = ["number", "duration", "money", "text", "choice"] as const;
export type StatsFieldType = (typeof STATS_FIELD_TYPES)[number];

export const STATS_AGGREGATIONS = ["sum", "avg", "min", "max", "last"] as const;
export type StatsAggregation = (typeof STATS_AGGREGATIONS)[number];

export const STATS_FREQUENCIES = ["daily", "weekly"] as const;
export type StatsFrequency = (typeof STATS_FREQUENCIES)[number];

const key = z.string().regex(/^[a-z0-9_]{1,40}$/);

export const statsFieldSchema = z.object({
  key,
  label: z.string().trim().min(1).max(60),
  type: z.enum(STATS_FIELD_TYPES),
  required: z.boolean().default(false),
  /** For `type: "choice"` only. */
  options: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  /** How this field rolls up across several submissions (a day, a week, a team). */
  aggregation: z.enum(STATS_AGGREGATIONS).default("sum"),
  showOnHome: z.boolean().default(true),
  showOnChatSummary: z.boolean().default(true),
});
export type StatsField = z.infer<typeof statsFieldSchema>;
export const statsFieldsSchema = z.array(statsFieldSchema).min(1).max(40);

export const statsCampaignsSchema = z.array(z.string().trim().min(1).max(60)).max(50);

export const statsTemplateSetupSchema = z.object({
  fields: statsFieldsSchema,
  campaigns: statsCampaignsSchema,
  frequency: z.enum(STATS_FREQUENCIES).default("daily"),
  /** 24-hour "HH:MM", or null for no fixed deadline. */
  deadlineTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .default(null),
});
export type StatsTemplateSetup = z.infer<typeof statsTemplateSetupSchema>;

export type StatsTemplate = StatsTemplateSetup & {
  id: string;
  teamId: string;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
};

export type StatsTemplateVersionSummary = {
  version: number;
  createdAt: string;
  createdBy: string | null;
};

/** Reads a team's reporting template: its members and HOD, and everyone with the
 * company view — same reach as a team tracker. `teamId: null` asks "any team at all"
 * (for deciding whether to show a menu link), not a specific one. */
export function canSeeStatsTemplate(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (hasCompanyView(actor)) return true;
  return teamId !== null && (actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId));
}

/** Submits daily stats for a team: its members and HOD — the people actually doing the
 * calling, not every company-wide viewer. */
export function canSubmitStats(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  return actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId);
}

/** Changes a team's reporting fields, campaigns and schedule: its HOD, the Manager and
 * the Admins — same reach as setting up a team tracker. `teamId: null` asks "manages
 * at least one team's template" (for deciding whether to show a menu link). */
export function canManageStatsTemplate(actor: Person, teamId: string | null): boolean {
  if (!actor.active) return false;
  if (["SUPER_ADMIN", "FOUNDER", "MANAGER"].includes(actor.accessLevel)) return true;
  return teamId === null ? actor.leadTeamIds.length > 0 : actor.leadTeamIds.includes(teamId);
}

/** Sees a team's stats (its own dashboard rollup or another team's, for management):
 * its HOD, and everyone with the company view. A plain team member sees only their own
 * submissions (`employee_id = me`), never this. */
export function canSeeTeamStats(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  return hasCompanyView(actor) || actor.leadTeamIds.includes(teamId);
}

/** A new team's first template, before its HOD has changed anything. */
export const DEFAULT_STATS_FIELDS: StatsField[] = [
  {
    key: "calls_done",
    label: "Calls Done",
    type: "number",
    required: true,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: true,
  },
  {
    key: "connected",
    label: "Connected",
    type: "number",
    required: true,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: true,
  },
  {
    key: "not_connected",
    label: "Not Connected",
    type: "number",
    required: false,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: false,
  },
  {
    key: "not_interested",
    label: "Not Interested",
    type: "number",
    required: false,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: false,
  },
  {
    key: "interested",
    label: "Interested",
    type: "number",
    required: false,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: true,
  },
  {
    key: "paid",
    label: "Paid",
    type: "number",
    required: false,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: true,
  },
  {
    key: "calling_duration",
    label: "Calling Duration (minutes)",
    type: "duration",
    required: false,
    aggregation: "sum",
    showOnHome: true,
    showOnChatSummary: false,
  },
];

/**
 * Connection rate is never its own field — it's always Connected ÷ Calls Done from
 * whichever totals are passed in, so every screen shows the same number the same way.
 * `null` when there's nothing to divide (no calls_done field, or it's zero).
 */
export function connectionRate(totals: Record<string, number>): number | null {
  const calls = totals.calls_done;
  const connected = totals.connected;
  if (!calls || connected === undefined) return null;
  return connected / calls;
}

/** A short key from a label ("Not Connected" → "not_connected"), unique among `taken`. */
export function statsKeyFromLabel(label: string, taken: string[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30) || "field";
  let candidate = base;
  for (let i = 2; taken.includes(candidate); i++) candidate = `${base}_${i}`;
  return candidate;
}
