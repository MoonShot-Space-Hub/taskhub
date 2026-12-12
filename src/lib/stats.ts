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

/** Up to this many `showOnChatSummary` fields show collapsed on a stats chat card —
 * everything else (including every calculated field) only shows after "Show more". */
export const MAX_PRIMARY_FIELDS = 3;

/** A cross-field check the HOD configures against their own template, enforced on both
 * the submit form and the server — e.g. "Connected cannot exceed Calls Done" (`max`), or
 * "Connected + Not Connected must equal Calls Done" (`sumEquals`, opt-in: never assumed
 * unless the HOD adds it). A rule is skipped wherever one of its own fields has no value
 * — the missing-vs-zero distinction stays, and a field left blank doesn't fail a rule
 * about it. */
export const STATS_VALIDATION_KINDS = ["max", "sumEquals"] as const;
export type StatsValidationKind = (typeof STATS_VALIDATION_KINDS)[number];
export const statsValidationRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("max"), field: key, mustNotExceed: key }),
  z.object({ kind: z.literal("sumEquals"), fields: z.array(key).min(2).max(10), total: key }),
]);
export type StatsValidationRule = z.infer<typeof statsValidationRuleSchema>;
export const statsValidationRulesSchema = z.array(statsValidationRuleSchema).max(20);

/** A HOD-configured calculated percentage (numerator ÷ denominator × 100) — generalizes
 * the one built-in Connection Rate to any pair of fields. Never a form input: always
 * computed from the submitted numbers and shown read-only, in the form, the preview and
 * the chat card. */
export const statsCalculatedFieldSchema = z.object({
  key,
  label: z.string().trim().min(1).max(60),
  numerator: key,
  denominator: key,
});
export type StatsCalculatedField = z.infer<typeof statsCalculatedFieldSchema>;
export const statsCalculatedFieldsSchema = z.array(statsCalculatedFieldSchema).max(10);

export const statsTemplateSetupSchema = z.object({
  /** The template's own name ("Daily Calling Stats") — shown as the Submit Stats
   * modal's subtitle and on every chat card, distinct from the team's own name. */
  name: z.string().trim().min(1).max(60).default("Daily Stats"),
  fields: statsFieldsSchema,
  campaigns: statsCampaignsSchema,
  frequency: z.enum(STATS_FREQUENCIES).default("daily"),
  /** 24-hour "HH:MM", or null for no fixed deadline. */
  deadlineTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .default(null),
  validationRules: statsValidationRulesSchema.default([]),
  calculatedFields: statsCalculatedFieldsSchema.default([]),
});
export type StatsTemplateSetup = z.infer<typeof statsTemplateSetupSchema>;

export type StatsTemplate = StatsTemplateSetup & {
  id: string;
  teamId: string;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
  /** Hidden from Submit Stats and Home, never deleted (owner, 2026-12-12). */
  archived: boolean;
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
 * calling — plus the Super Admin, who may submit for any team (so the one account that
 * sets templates up can also enter or correct data without switching view). Not every
 * company-wide viewer: a Manager or Admin (Founder) still can't, same as before. */
export function canSubmitStats(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  return actor.teamIds.includes(teamId) || actor.leadTeamIds.includes(teamId);
}

/** Which of these teams the actor may submit stats for — used in a chat that isn't
 * itself tied to one team (a custom group, "All HODs"), where Submit Stats needs a
 * team picker instead of one fixed team. */
export function submittableTeamIds(actor: Person, teamIds: string[]): string[] {
  return teamIds.filter((id) => canSubmitStats(actor, id));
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
    // Not primary — calls_done/connected/paid are already the 3 the card shows
    // collapsed (MAX_PRIMARY_FIELDS); this still shows under "Show more".
    showOnChatSummary: false,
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

/** A new team's first template also starts with these two sensible checks — Connected
 * and Not Connected can never add up to more than Calls Done. The HOD may remove or
 * add to these; neither is assumed for a team that changes its own fields. */
export const DEFAULT_STATS_VALIDATION_RULES: StatsValidationRule[] = [
  { kind: "max", field: "connected", mustNotExceed: "calls_done" },
  { kind: "max", field: "not_connected", mustNotExceed: "calls_done" },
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

/** One field, frozen with its label at submit time — a chat card stays readable even
 * if the template's labels or fields change later. `primary` is absent on a card built
 * before this existed (treat that as "show it collapsed, nothing more to expand"). */
export type StatsCardField = {
  key: string;
  label: string;
  value: string | number;
  primary?: boolean;
};

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const statsSubmissionInputSchema = z.object({
  reportingDate: z.string().regex(isoDate),
  campaign: z.string().trim().max(60).default(""),
  values: z.record(z.string(), z.unknown()).default({}),
  /** Which team this is for, when the chat itself isn't tied to one (a custom group,
   * "All HODs"). Ignored for a team's own chat — that one always uses its own team. */
  teamId: z.uuid().nullable().default(null),
  /** Which of the team's templates this report is for (a team may have several). */
  templateId: z.uuid().nullable().default(null),
});
export type StatsSubmissionInput = z.infer<typeof statsSubmissionInputSchema>;

/**
 * Cleans the values typed in the submit form against the team's current template:
 * unknown keys are dropped, a blank field is left out entirely (missing, not zero —
 * typing "0" keeps it), numbers/duration/money become numbers, a choice must be one
 * of its options. Returns the first problem's field key when something is wrong.
 */
export function cleanStatsValues(
  fields: StatsField[],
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
      case "duration":
      case "money": {
        const n = Number(text.replace(/[,₹\s]/g, ""));
        if (!Number.isFinite(n) || n < 0 || n > 1e9) return { ok: false, field: field.key };
        values[field.key] = n;
        break;
      }
      case "choice":
        if (!(field.options ?? []).includes(text)) return { ok: false, field: field.key };
        values[field.key] = text;
        break;
      default:
        values[field.key] = text.slice(0, 2000);
    }
  }
  return { ok: true, values };
}

/** The first required field with no value, or `null` when every required field is
 * filled in. */
export function missingRequiredField(
  fields: StatsField[],
  values: Record<string, string | number>,
): string | null {
  return fields.find((f) => f.required && values[f.key] === undefined)?.key ?? null;
}

/** The chat card's own frozen fields: only the ones the template marks
 * `showOnChatSummary`, with their current label, in template order. */
export function cardFieldsFor(
  fields: StatsField[],
  values: Record<string, string | number>,
): StatsCardField[] {
  return fields
    .filter((f) => f.showOnChatSummary && values[f.key] !== undefined)
    .map((f) => ({ key: f.key, label: f.label, value: values[f.key]! }));
}

/**
 * The first rule a set of submitted values breaks, or `null` when every configured
 * rule is satisfied. A rule involving a field with no value is skipped outright — the
 * missing-vs-zero distinction stays, and leaving a field blank never fails a rule about
 * it. Run on both the submit form (inline error) and the server (reject the save).
 */
export function validateStatsRules(
  rules: StatsValidationRule[],
  values: Record<string, string | number>,
): { field: string; otherField: string } | null {
  for (const rule of rules) {
    if (rule.kind === "max") {
      const a = values[rule.field];
      const b = values[rule.mustNotExceed];
      if (typeof a === "number" && typeof b === "number" && a > b) {
        return { field: rule.field, otherField: rule.mustNotExceed };
      }
    } else {
      const parts = rule.fields.map((k) => values[k]);
      const total = values[rule.total];
      if (typeof total === "number" && parts.every((v) => typeof v === "number")) {
        const sum = (parts as number[]).reduce((a, b) => a + b, 0);
        if (sum !== total) return { field: rule.total, otherField: rule.fields.join(" + ") };
      }
    }
  }
  return null;
}

/**
 * Every HOD-configured calculated field's value (numerator ÷ denominator × 100), keyed
 * by its own key — `null` when it can't be computed (denominator missing or zero).
 * Never a form input: always derived from the submitted numbers.
 */
export function calculatedFieldValues(
  calculatedFields: StatsCalculatedField[],
  values: Record<string, string | number>,
): Record<string, number | null> {
  const result: Record<string, number | null> = {};
  for (const f of calculatedFields) {
    const num = values[f.numerator];
    const den = values[f.denominator];
    result[f.key] =
      typeof num === "number" && typeof den === "number" && den !== 0 ? num / den : null;
  }
  return result;
}

/**
 * The chat card's full snapshot, frozen at submit time: up to `MAX_PRIMARY_FIELDS`
 * `showOnChatSummary` fields (in template order) tagged `primary: true` for the
 * collapsed card, every other field with a value tagged `primary: false` for "Show
 * more", and every calculated field (the built-in Connection Rate plus any
 * HOD-configured ones) appended at the end, always non-primary. A card built from a
 * template saved before this existed has no `primary` tag on any of its fields — read
 * that as "show them all collapsed, nothing more to expand" (see `StatsMessage`).
 */
export function statsCardSnapshotFor(
  fields: StatsField[],
  calculatedFields: StatsCalculatedField[],
  values: Record<string, string | number>,
): StatsCardField[] {
  const withValue = fields.filter((f) => values[f.key] !== undefined);
  const primaryKeys = new Set(
    withValue
      .filter((f) => f.showOnChatSummary)
      .slice(0, MAX_PRIMARY_FIELDS)
      .map((f) => f.key),
  );
  const result: StatsCardField[] = withValue.map((f) => ({
    key: f.key,
    label: f.label,
    value: values[f.key]!,
    primary: primaryKeys.has(f.key),
  }));

  const numericValues: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "number") numericValues[k] = v;
  const builtInRate = connectionRate(numericValues);
  if (builtInRate !== null) {
    result.push({
      key: "connection_rate",
      label: "Connection Rate",
      value: `${Math.round(builtInRate * 100)}%`,
      primary: false,
    });
  }
  for (const [key, rate] of Object.entries(calculatedFieldValues(calculatedFields, values))) {
    if (rate === null) continue;
    const field = calculatedFields.find((f) => f.key === key)!;
    result.push({ key, label: field.label, value: `${Math.round(rate * 100)}%`, primary: false });
  }
  return result;
}

export type MyStatsRow = {
  reportingDate: string;
  campaign: string;
  values: Record<string, string | number>;
};

export type MyStatsCampaignSummary = {
  campaign: string;
  totals: Record<string, number | string>;
  connectionRate: number | null;
};

/**
 * Rolls up a person's own submissions in a date range into one summary per campaign
 * (`""` for a team with no campaigns), using each field's own aggregation rule
 * (sum/avg/min/max/last) across the days in range. Text and choice fields always use
 * "last" regardless of their own setting — summing or averaging text makes no sense.
 * A field missing from every row in range is left out of `totals` entirely (the same
 * missing-vs-zero distinction `cleanStatsValues` already keeps).
 */
export function aggregateMyStats(
  fields: StatsField[],
  rows: MyStatsRow[],
): MyStatsCampaignSummary[] {
  const byCampaign = new Map<string, MyStatsRow[]>();
  for (const row of rows) {
    const list = byCampaign.get(row.campaign) ?? [];
    list.push(row);
    byCampaign.set(row.campaign, list);
  }

  const summaries: MyStatsCampaignSummary[] = [];
  for (const [campaign, campaignRows] of byCampaign) {
    const sorted = [...campaignRows].sort((a, b) => a.reportingDate.localeCompare(b.reportingDate));
    const totals: Record<string, number | string> = {};
    for (const field of fields) {
      const numeric =
        field.type === "number" || field.type === "duration" || field.type === "money";
      const values = sorted
        .map((r) => r.values[field.key])
        .filter((v): v is string | number => v !== undefined);
      if (values.length === 0) continue;
      if (!numeric) {
        totals[field.key] = values[values.length - 1]!;
        continue;
      }
      const nums = values.map(Number);
      switch (field.aggregation) {
        case "sum":
          totals[field.key] = nums.reduce((a, b) => a + b, 0);
          break;
        case "avg":
          totals[field.key] = nums.reduce((a, b) => a + b, 0) / nums.length;
          break;
        case "min":
          totals[field.key] = Math.min(...nums);
          break;
        case "max":
          totals[field.key] = Math.max(...nums);
          break;
        case "last":
          totals[field.key] = nums[nums.length - 1]!;
          break;
      }
    }
    const numericTotals: Record<string, number> = {};
    for (const [k, v] of Object.entries(totals)) if (typeof v === "number") numericTotals[k] = v;
    summaries.push({ campaign, totals, connectionRate: connectionRate(numericTotals) });
  }
  return summaries.sort((a, b) => a.campaign.localeCompare(b.campaign));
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
