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
import { startOfWeek } from "./dates.ts";
import { isWorkingDay, nextWorkingDay, type WorkCalendar } from "./workdays.ts";
import { STATS_APPROVAL_FROM } from "./stats-dates";
import { evaluateFormula, formulaKeys, parseFormula } from "./stats-formula.ts";

export { STATS_APPROVAL_FROM, statsDayLabel } from "./stats-dates";

export const STATS_FIELD_TYPES = ["number", "duration", "money", "text", "choice"] as const;
export type StatsFieldType = (typeof STATS_FIELD_TYPES)[number];

export const STATS_AGGREGATIONS = ["sum", "avg", "min", "max", "last"] as const;
export type StatsAggregation = (typeof STATS_AGGREGATIONS)[number];

export const STATS_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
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
export const STATS_CALC_FORMATS = ["percent", "money", "number", "ratio"] as const;
export type StatsCalcFormat = (typeof STATS_CALC_FORMATS)[number];
export const STATS_CALC_ROLLUPS = ["totals", "average"] as const;
export type StatsCalcRollup = (typeof STATS_CALC_ROLLUPS)[number];
export const statsCalculatedFieldSchema = z
  .object({
    key,
    label: z.string().trim().min(1).max(60),
    /** The old "A ÷ B as a %" columns (saved before formulas existed). */
    numerator: key.optional(),
    denominator: key.optional(),
    /** A free formula over column keys, e.g. "amount_spent / leads" (owner, 2026-12-18,
     *  the Ads campaign sheet). Used instead of numerator/denominator when set. A
     *  formula may also use calculated columns listed above it. */
    formula: z.string().trim().max(300).optional(),
    /** How the answer is shown: 45% · ₹5,559 · 872 · 0.54. */
    format: z.enum(STATS_CALC_FORMATS).default("percent"),
    /** Over several entries (a week, the whole team): "totals" = work the formula out
     *  once from the added-up numbers (the week's CPL = the week's spend ÷ the week's
     *  leads); "average" = work it out for each entry, then take the average of those
     *  answers (owner, 2026-12-22: "total from the columns, avg from that avg"). A later
     *  formula that uses this one gets whichever of the two this one gives. */
    rollup: z.enum(STATS_CALC_ROLLUPS).optional(),
    /** On the chat card without tapping "Show more" (formula templates only — the
     *  Ads team picks what its summary shows, 2026-12-22). Absent = shown. */
    showOnChatSummary: z.boolean().optional(),
    /** A helper formula: used inside other formulas, never on the chat card, not even
     *  after "Show more" (owner, 2026-12-22). Reports still show it. */
    hiddenInChat: z.boolean().optional(),
  })
  .refine((c) => (c.formula ? parseFormula(c.formula) !== null : !!c.numerator && !!c.denominator));
export type StatsCalculatedField = z.infer<typeof statsCalculatedFieldSchema>;
export const statsCalculatedFieldsSchema = z.array(statsCalculatedFieldSchema).max(20);

const statsDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const statsTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const statsLeadFieldsSchema = z.object({
  callsField: key.nullable().default(null),
  convertedField: key.nullable().default(null),
});
export type StatsLeadFields = z.infer<typeof statsLeadFieldsSchema>;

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
  /** For an event template with leads given to each caller (owner, 2026-12-12): which
   * of its own fields count "calls made" (Pending = leads − calls made) and "converted"
   * (Conversion = converted ÷ leads). null = the usual "calls_done" / "paid". */
  leadFields: statsLeadFieldsSchema.default({ callsField: null, convertedField: null }),
  /** An event's first and last day (owner, 2026-12-12); null = no fixed dates. */
  startDate: statsDate.nullable().default(null),
  endDate: statsDate.nullable().default(null),
  /** "HH:MM" India time on the start / end day (owner, 2026-12-16): the template shows in
   * Submit Stats from the start moment and disappears at the end moment. null = the
   * start of the first day / the end of the last day. */
  startTime: statsTime.nullable().default(null),
  endTime: statsTime.nullable().default(null),
  /** "HH:MM": each reporting day (by frequency) at this time, everyone who sends this
   * template gets "Submit your stats today" (owner, 2026-12-16). null = no reminder. */
  askTime: statsTime.nullable().default(null),
  /** "HH:MM": at this time each day, any day with stats sent that the HOD hasn't
   * approved yet is approved automatically (owner, 2026-12-16: "if they forgot to
   * approve, then it should be directly submitted"). null = the HOD always approves. */
  autoApproveTime: statsTime.nullable().default(null),
  /** The people picked to call for it — only they send it. Empty = the whole team. */
  callerIds: z.array(z.uuid()).max(300).default([]),
  /** A note for the people sending it (owner, 2026-12-18, Ads campaigns), shown in
   * Submit Stats. Kept in the `lead_fields` JSON like the times — no database change. */
  note: z.string().trim().max(1000).nullable().default(null),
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

/** Checks, corrects and approves a team's daily stats, marks someone "On leave" and
 * sets each caller's leads (owner, 2026-12-12: "handled by Sagar and Rahul", the Sales
 * HODs): the team's HOD, plus the Super Admin. Not the Manager or an Admin — they are
 * who an approved day is shared with. */
export function canReviewStats(actor: Person, teamId: string): boolean {
  if (!actor.active) return false;
  if (actor.accessLevel === "SUPER_ADMIN") return true;
  return actor.leadTeamIds.includes(teamId);
}

/** Sends this template: one of its picked callers (anyone on the team when none). */
export function isStatsCaller(template: { callerIds: string[] }, employeeId: string): boolean {
  return template.callerIds.length === 0 || template.callerIds.includes(employeeId);
}

/** A reporting day inside the event's own dates (any day when it has none). */
export function inStatsEvent(
  template: { startDate: string | null; endDate: string | null },
  date: string,
): boolean {
  return (
    (!template.startDate || date >= template.startDate) &&
    (!template.endDate || date <= template.endDate)
  );
}

export type StatsWindow = {
  startDate: string | null;
  endDate: string | null;
  startTime?: string | null;
  endTime?: string | null;
};

export type StatsTemplateStatus = "upcoming" | "running" | "ended";

/** Where a template stands at this India date and "HH:MM" time: not started yet, open,
 * or past its end (owner, 2026-12-16: "after the deadline it should get disappeared from
 * the submit stats"). No dates = always running. The end minute itself is still open. */
export function statsTemplateStatus(
  template: StatsWindow,
  today: string,
  time: string,
): StatsTemplateStatus {
  const now = `${today} ${time}`;
  if (template.startDate && now < `${template.startDate} ${template.startTime ?? "00:00"}`) {
    return "upcoming";
  }
  if (template.endDate && now > `${template.endDate} ${template.endTime ?? "23:59"}`) {
    return "ended";
  }
  return "running";
}

/**
 * Is `date` a day to ask for this template's stats? Daily: every working day (or, for a
 * template with its own dates, every day of it — events run on weekends too). Weekly:
 * the first working day of the week. Monthly: the first working day of the month.
 */
export function isStatsAskDay(
  template: { frequency: StatsFrequency; startDate: string | null; endDate: string | null },
  date: string,
  calendar: WorkCalendar = {},
): boolean {
  if (template.frequency === "weekly") {
    return date === nextWorkingDay(startOfWeek(date), calendar);
  }
  if (template.frequency === "monthly") {
    return date === nextWorkingDay(`${date.slice(0, 7)}-01`, calendar);
  }
  if (template.startDate || template.endDate) return true;
  return isWorkingDay(date, calendar);
}

/** Shown in Submit Stats right now: started and not yet past its end moment. */
export function statsTemplateOpen(template: StatsWindow, today: string, time: string): boolean {
  return statsTemplateStatus(template, today, time) === "running";
}

export function isStatsDayApproved(date: string, approvedDates: ReadonlySet<string>): boolean {
  return date < STATS_APPROVAL_FROM || approvedDates.has(date);
}

export type StatsLeadSummary = {
  leads: number;
  /** Calls made so far (all days), or null when the template has no such field. */
  called: number | null;
  pending: number | null;
  converted: number | null;
  /** converted ÷ leads, 0..1. */
  conversion: number | null;
};

/** One caller's (or the whole team's) leads picture, like Sagar's call report: leads
 * given, calls made, calls pending (never below 0) and lead-to-conversion ratio. */
/**
 * Which fields count "calls made" and "converted": the ones the template names, else
 * the usual keys ("calls_done", "paid"), else a field labelled like them ("Calls Done",
 * "Dialled Calls"; "Paid", "Converted") — so a template that never set them still gets
 * Pending and Conversion, like the Excel call report (owner, 2026-12-16).
 */
export function effectiveLeadFields(template: {
  fields: Pick<StatsField, "key" | "label">[];
  leadFields: StatsLeadFields;
}): StatsLeadFields {
  const has = (k: string) => template.fields.some((f) => f.key === k);
  const byLabel = (re: RegExp) => template.fields.find((f) => re.test(f.label.trim()))?.key ?? null;
  return {
    callsField:
      template.leadFields.callsField ??
      (has("calls_done") ? "calls_done" : byLabel(/^(calls? done|dial+ed( calls)?|total calls)$/i)),
    convertedField:
      template.leadFields.convertedField ??
      (has("paid") ? "paid" : byLabel(/^(paid|converted|converted \(paid\))$/i)),
  };
}

export function leadSummary(
  leads: number,
  totals: Record<string, number | string>,
  leadFields: StatsLeadFields,
): StatsLeadSummary {
  const num = (k: string) => (typeof totals[k] === "number" ? (totals[k] as number) : null);
  const called = num(leadFields.callsField ?? "calls_done");
  const converted = num(leadFields.convertedField ?? "paid");
  return {
    leads,
    called,
    pending: called === null ? null : Math.max(0, leads - called),
    converted,
    conversion: converted === null || leads === 0 ? null : converted / leads,
  };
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
  /** A worked-out number (CPL, ROAS…), shown under "Results" on the card. */
  calc?: boolean;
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
  // Columns plus the calculated answers so far, so a later formula can use an earlier
  // one ("Total Revenue / Amount Spent").
  const known: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "number") known[k] = v;
  for (const f of calculatedFields) {
    let value: number | null;
    if (f.formula) {
      value = evaluateFormula(f.formula, known);
    } else {
      const num = f.numerator ? values[f.numerator] : undefined;
      const den = f.denominator ? values[f.denominator] : undefined;
      value = typeof num === "number" && typeof den === "number" && den !== 0 ? num / den : null;
    }
    result[f.key] = value;
    known[f.key] = value;
  }
  return result;
}

/** A template with formula columns (only the Ads campaign sheet so far). Its chat card
 *  shows whatever the team ticked — no 3-field limit — and never Sales' built-in
 *  "Connection Rate"; every other template behaves exactly as before. */
export function isFormulaTemplate(calculatedFields: StatsCalculatedField[]): boolean {
  return calculatedFields.some((c) => !!c.formula);
}

/** Each entry's own answer for every formula, kept so an "average" formula can be
 *  rolled up as the average of those answers. */
export function entryFormulaAnswers(
  formulas: StatsCalculatedField[],
  entries: Record<string, string | number>[],
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const values of entries) {
    const numeric: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) if (typeof v === "number") numeric[k] = v;
    for (const [key, v] of Object.entries(calculatedFieldValues(formulas, numeric))) {
      if (v === null || !Number.isFinite(v)) continue;
      (out[key] ??= []).push(v);
    }
  }
  return out;
}

/** Joins several summaries' per-entry answers (people, campaigns) into one. */
export function mergeEntryAnswers(
  lists: (Record<string, number[]> | undefined)[],
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const list of lists)
    for (const [k, v] of Object.entries(list ?? {})) (out[k] ??= []).push(...v);
  return out;
}

/** Every formula over several entries: "totals" ones from the added-up numbers,
 *  "average" ones as the average of each entry's own answer. In order, so a formula
 *  can use any formula above it. */
export function rolledUpFormulaValues(
  formulas: StatsCalculatedField[],
  totals: Record<string, number>,
  perEntry: Record<string, number[]>,
): Record<string, number | null> {
  const known: Record<string, number | null> = { ...totals };
  const result: Record<string, number | null> = {};
  for (const c of formulas) {
    let value: number | null;
    if (c.rollup === "average") {
      const list = perEntry[c.key] ?? [];
      value = list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
    } else if (c.formula) {
      value = evaluateFormula(c.formula, known);
    } else {
      value = calculatedFieldValues([c], totals)[c.key] ?? null;
    }
    result[c.key] = value;
    known[c.key] = value;
  }
  return result;
}

/** A calculated answer as people read it: "45%", "₹5,559", "-1,10,098", "0.54". */
export function formatCalculated(
  value: number | null | undefined,
  format: StatsCalcFormat,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  // Rupees: whole above ₹100 (₹5,559), with paise below it (₹0.33), like the sheet.
  const whole = (n: number) =>
    Math.abs(n) < 100
      ? n.toLocaleString("en-IN", { maximumFractionDigits: 2 })
      : Math.round(n).toLocaleString("en-IN");
  switch (format) {
    case "percent":
      return `${Math.round(value * 100)}%`;
    case "money":
      return value < 0 ? `-₹${whole(-value)}` : `₹${whole(value)}`;
    case "ratio":
      return value.toFixed(2);
    case "number":
      return Number.isInteger(value)
        ? whole(value)
        : value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
}

/** Every column key a calculated column may use: the template's own columns and
 *  the calculated columns listed before it. `null` = the formula itself is broken. */
export function unknownFormulaKeys(
  calc: StatsCalculatedField,
  fieldKeys: string[],
  earlierCalcKeys: string[],
): string[] | null {
  if (!calc.formula) {
    return [calc.numerator ?? "", calc.denominator ?? ""].filter((k) => !fieldKeys.includes(k));
  }
  const keys = formulaKeys(calc.formula);
  if (!keys) return null;
  return keys.filter((k) => !fieldKeys.includes(k) && !earlierCalcKeys.includes(k));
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
  const formulaTemplate = isFormulaTemplate(calculatedFields);
  const primaryKeys = new Set(
    withValue
      .filter((f) => f.showOnChatSummary)
      .slice(0, formulaTemplate ? undefined : MAX_PRIMARY_FIELDS)
      .map((f) => f.key),
  );
  const result: StatsCardField[] = withValue.map((f) => ({
    key: f.key,
    label: f.label,
    // Money as ₹31,000 on the card (Ads' Amount Spent), like everywhere else.
    value:
      f.type === "money" && typeof values[f.key] === "number"
        ? formatCalculated(values[f.key] as number, "money")
        : values[f.key]!,
    primary: primaryKeys.has(f.key),
  }));

  const numericValues: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "number") numericValues[k] = v;
  // Sales' own "Connected ÷ Calls Done" — never on a formula template, even when its
  // columns happen to be named calls_done / connected (the Ads template was).
  const builtInRate = formulaTemplate ? null : connectionRate(numericValues);
  if (builtInRate !== null) {
    result.push({
      key: "connection_rate",
      label: "Connection Rate",
      value: `${Math.round(builtInRate * 100)}%`,
      primary: false,
    });
  }
  for (const [key, answer] of Object.entries(calculatedFieldValues(calculatedFields, values))) {
    if (answer === null) continue;
    const field = calculatedFields.find((f) => f.key === key)!;
    if (formulaTemplate && field.hiddenInChat) continue;
    result.push({
      key,
      label: field.label,
      value: formatCalculated(answer, field.format),
      primary: formulaTemplate ? field.showOnChatSummary !== false : false,
      // Only formula columns (Ads) — Sales' older "A ÷ B" ones keep their card as it was.
      ...(field.formula ? { calc: true } : {}),
    });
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
  /** Each entry's own formula answers, for "average" formulas (see `rollup`). */
  entryAnswers?: Record<string, number[]>;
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
  /** Calculated columns, worked out from the totals (CPL of the week = the week's
   *  spend ÷ the week's leads, never an average of daily CPLs). */
  calculatedFields: StatsCalculatedField[] = [],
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
    const formulaColumns = calculatedFields.filter((c) => c.formula);
    const entryAnswers = entryFormulaAnswers(
      formulaColumns,
      sorted.map((r) => r.values),
    );
    const answers = rolledUpFormulaValues(formulaColumns, numericTotals, entryAnswers);
    for (const c of formulaColumns) {
      const answer = answers[c.key];
      if (answer !== null && answer !== undefined)
        totals[c.key] = formatCalculated(answer, c.format);
    }
    summaries.push({
      campaign,
      totals,
      connectionRate: formulaColumns.length ? null : connectionRate(numericTotals),
      ...(formulaColumns.length ? { entryAnswers } : {}),
    });
  }
  return summaries.sort((a, b) => a.campaign.localeCompare(b.campaign));
}

/**
 * The template's calculated columns as read-only columns, to show after the typed-in
 * ones on Home, Team Stats, the report and the Excel download. Their values come from
 * `aggregateMyStats(..., calculatedFields)` as ready-to-read text ("₹5,559").
 */
export function calculatedAsColumns(calculatedFields: StatsCalculatedField[]): StatsField[] {
  // Only formula columns: the old "A ÷ B %" ones never showed here (Sales' templates
  // stay exactly as they were until someone edits and saves them).
  return calculatedFields
    .filter((c) => c.formula)
    .map((c) => ({
      key: c.key,
      label: c.label,
      type: "text",
      required: false,
      aggregation: "last",
      showOnHome: true,
      showOnChatSummary: false,
    }));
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

/** One sent entry's boxes for a report: every typed-in value (money as ₹), then every
 *  formula column worked out from that entry's own numbers. */
export function statsEntryCells(
  fields: StatsField[],
  calculatedFields: StatsCalculatedField[],
  values: Record<string, string | number>,
): { key: string; label: string; value: string; calculated: boolean }[] {
  const formulaColumns = calculatedFields.filter((c) => c.formula);
  const numeric: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "number") numeric[k] = v;
  const answers = calculatedFieldValues(formulaColumns, numeric);
  return [
    ...fields
      .filter((f) => values[f.key] !== undefined)
      .map((f) => {
        const v = values[f.key]!;
        return {
          key: f.key,
          label: f.label,
          value:
            f.type === "money" && typeof v === "number" ? formatCalculated(v, "money") : String(v),
          calculated: false,
        };
      }),
    ...formulaColumns
      .filter((c) => answers[c.key] !== null && answers[c.key] !== undefined)
      .map((c) => ({
        key: c.key,
        label: c.label,
        value: formatCalculated(answers[c.key]!, c.format),
        calculated: true,
      })),
  ];
}
