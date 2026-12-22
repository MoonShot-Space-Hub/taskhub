import "server-only";
import { z } from "zod";
import { istDate, istTime, startOfWeek } from "@/lib/dates";
import type { CurrentEmployee } from "@/lib/session";
import type { WorkCalendar } from "@/lib/workdays";
import {
  aggregateMyStats,
  calculatedAsColumns,
  unknownFormulaKeys,
  canManageStatsTemplate,
  effectiveLeadFields,
  canReviewStats,
  inStatsEvent,
  isStatsAskDay,
  isStatsCaller,
  isStatsDayApproved,
  statsTemplateOpen,
  statsTemplateStatus,
  type StatsTemplateStatus,
  leadSummary,
  STATS_APPROVAL_FROM,
  canSeeTeamStats,
  type StatsCalculatedField,
  statsEntryCells,
  canSubmitStats as canSubmitStatsFor,
  cleanStatsValues,
  missingRequiredField,
  statsCalculatedFieldsSchema,
  statsCampaignsSchema,
  statsCardSnapshotFor,
  statsFieldsSchema,
  statsSubmissionInputSchema,
  statsTemplateSetupSchema,
  statsValidationRulesSchema,
  validateStatsRules,
  type MyStatsCampaignSummary,
  type StatsField,
  type StatsLeadFields,
  type StatsLeadSummary,
  type StatsTemplate,
  type StatsTemplateVersionSummary,
  isFormulaTemplate,
} from "@/lib/stats";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import { alertChat, markRead } from "./messages";

/**
 * MV Stats reporting templates (Part 1) and Submit Stats (Part 2). Reads go through
 * the person's session (RLS); writes go through here: zod → permissions → service-role
 * client. Nothing is overwritten: every template save is a new version, and every
 * submission or correction posts its own new, immutable chat message/card.
 */

export type StatsError =
  | "notAllowed"
  | "notFound"
  | "setupInvalid"
  | "templateMissing"
  | "campaignInvalid"
  | "dateInvalid"
  | "valueInvalid"
  | "requiredMissing"
  | "ruleViolation"
  | "dayApproved"
  | "outsideEvent"
  | "templateClosed"
  | "notCaller"
  | "generic";
export type StatsResult =
  { ok: true; id?: string } | { ok: false; error: StatsError; field?: string };

const uuid = z.uuid();

type TemplateRow = {
  id: string;
  team_id: string;
  current_version: number;
  archived_at?: string | null;
};
const TEMPLATE_COLUMNS = "id, team_id, current_version, archived_at";
const VERSION_COLUMNS =
  "version, name, fields, campaigns, frequency, deadline_time, validation_rules, calculated_fields, lead_fields, starts_on, ends_on, caller_ids, created_by, created_at";
type VersionRow = {
  version: number;
  name: string;
  fields: unknown;
  campaigns: unknown;
  frequency: string;
  deadline_time: string | null;
  validation_rules: unknown;
  calculated_fields: unknown;
  lead_fields: unknown;
  starts_on: string | null;
  ends_on: string | null;
  caller_ids: string[] | null;
  created_by: string | null;
  created_at: string;
};

/**
 * A template's start / end time and a "monthly" frequency (owner, 2026-12-16) live in
 * the existing `lead_fields` JSON, so no database change was needed ("add this in the
 * existing one"): `{ callsField, convertedField, startTime, endTime, frequency,
 * askTime, autoApproveTime }`.
 * The `frequency` column only allows daily / weekly, so a monthly template stores
 * "weekly" there and its real frequency here.
 */
function timesOf(leadFields: unknown): {
  startTime: string | null;
  endTime: string | null;
  frequency: string | null;
  askTime: string | null;
  autoApproveTime: string | null;
  note: string | null;
} {
  const o = (leadFields && typeof leadFields === "object" ? leadFields : {}) as Record<
    string,
    unknown
  >;
  const time = (x: unknown) =>
    typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : null;
  return {
    startTime: time(o.startTime),
    endTime: time(o.endTime),
    frequency: typeof o.frequency === "string" ? o.frequency : null,
    askTime: time(o.askTime),
    autoApproveTime: time(o.autoApproveTime),
    note: typeof o.note === "string" && o.note.trim() ? o.note.trim().slice(0, 1000) : null,
  };
}

function toTemplate(template: TemplateRow, v: VersionRow): StatsTemplate | null {
  const extra = timesOf(v.lead_fields);
  const parsed = statsTemplateSetupSchema.safeParse({
    name: v.name,
    fields: v.fields,
    campaigns: v.campaigns,
    frequency: extra.frequency ?? v.frequency,
    deadlineTime: v.deadline_time,
    validationRules: v.validation_rules,
    calculatedFields: v.calculated_fields,
    leadFields: v.lead_fields ?? undefined,
    startDate: v.starts_on,
    endDate: v.ends_on,
    startTime: extra.startTime,
    endTime: extra.endTime,
    askTime: extra.askTime,
    autoApproveTime: extra.autoApproveTime,
    callerIds: v.caller_ids ?? [],
    note: extra.note,
  });
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    id: template.id,
    teamId: template.team_id,
    version: v.version,
    updatedAt: v.created_at,
    updatedBy: v.created_by,
    archived: Boolean(template.archived_at),
  };
}

/** The current version of each of these templates, in the same order (a template whose
 * current version doesn't parse is left out). */
async function withCurrentVersions(
  db: SessionDb,
  templates: TemplateRow[],
): Promise<StatsTemplate[]> {
  if (templates.length === 0) return [];
  const { data } = await db
    .from("stats_template_versions")
    .select(`template_id, ${VERSION_COLUMNS}`)
    .in(
      "template_id",
      templates.map((t) => t.id),
    );
  const rows = (data ?? []) as (VersionRow & { template_id: string })[];
  return templates.flatMap((t) => {
    const v = rows.find((r) => r.template_id === t.id && r.version === t.current_version);
    const parsed = v ? toTemplate(t, v) : null;
    return parsed ? [parsed] : [];
  });
}

/**
 * A team's reporting templates (owner, 2026-12-12: a team may have several, e.g.
 * "Daily Calls" and "Events"), by name (owner, 2026-12-14: so an event picker is easy
 * to scan once a team has several), each at its current version — only the active
 * ones unless `includeArchived`. Empty when the HOD hasn't set one up yet, or this
 * person may not see the team's (RLS).
 */
export async function loadStatsTemplates(
  teamId: string,
  { includeArchived = false }: { includeArchived?: boolean } = {},
): Promise<StatsTemplate[]> {
  if (!uuid.safeParse(teamId).success) return [];
  const supabase = await createSessionClient();
  let query = supabase
    .from("stats_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("team_id", teamId)
    .order("created_at", { ascending: true });
  if (!includeArchived) query = query.is("archived_at", null);
  const { data } = await query;
  const templates = await withCurrentVersions(supabase, (data ?? []) as TemplateRow[]);
  return templates.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every past version of one template, newest first (who changed what, and when). */
export async function loadStatsTemplateHistory(
  templateId: string,
): Promise<StatsTemplateVersionSummary[]> {
  if (!uuid.safeParse(templateId).success) return [];
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("stats_template_versions")
    .select("version, created_by, created_at")
    .eq("template_id", templateId)
    .order("version", { ascending: false })
    .limit(50);
  return (data ?? []).map((r) => ({
    version: r.version as number,
    createdAt: r.created_at as string,
    createdBy: r.created_by as string | null,
  }));
}

/** Every team this person may manage a reporting template for (their own led team(s),
 * or every team for a company-wide role). */
export function statsTemplateTeamsFor(actor: CurrentEmployee, allTeamIds: string[]): string[] {
  return allTeamIds.filter((id) => canManageStatsTemplate(actor, id));
}

/** Which of these teams already have a reporting template set up — used to pick a
 * sensible default for a company-wide "Team Stats" picker (prefer a team that
 * actually has one over an arbitrary, alphabetically-first team with nothing
 * configured yet). */
export async function teamsWithStatsTemplates(teamIds: readonly string[]): Promise<Set<string>> {
  if (teamIds.length === 0) return new Set();
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("stats_templates")
    .select("team_id")
    .in("team_id", teamIds)
    .is("archived_at", null);
  return new Set((data ?? []).map((r) => r.team_id as string));
}

/** "all" = every day of the template so far: its whole run (a template report). */
export type MyStatsRange = "today" | "week" | "month" | "custom" | "event" | "all";

/** The first day of a Today / This week / This month range ending on `today`. */
function rangeFrom(range: "today" | "week" | "month", today: string): string {
  if (range === "today") return today;
  if (range === "week") return startOfWeek(today);
  return `${today.slice(0, 7)}-01`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A specific date, or a "from .. to" range — Team Stats' own picker (owner,
 * 2026-12-11: "date wise... range wise... from this date to this date"), on top of
 * the preset Today/This week/This month ranges "My Stats" and "Team Stats" already
 * had. A bad or missing custom date just falls back to today, and `from` is clamped
 * to never land after `to` — there's no wrong input that can widen the query past
 * what the two fields show. */
export type StatsRangeInput = { range: MyStatsRange; from?: string; to?: string };

export function resolveStatsRange(
  input: StatsRangeInput,
  today: string,
  event?: { startDate: string | null; endDate: string | null },
): { from: string; to: string } {
  if (input.range === "all") {
    // The template's whole run so far: its first day (or the start of records) to its
    // last day, or today while it is still running.
    const to = event?.endDate && event.endDate < today ? event.endDate : today;
    const from = event?.startDate && event.startDate <= to ? event.startDate : "2026-01-01";
    return { from, to };
  }
  if (input.range === "event") {
    // The whole event so far: its first day to its last (or today, while it runs).
    const to = event?.endDate && event.endDate < today ? event.endDate : today;
    const from =
      event?.startDate && event.startDate <= to ? event.startDate : rangeFrom("month", to);
    return { from, to };
  }
  if (input.range !== "custom") return { from: rangeFrom(input.range, today), to: today };
  const to = input.to && DATE_RE.test(input.to) && input.to <= today ? input.to : today;
  const from = input.from && DATE_RE.test(input.from) && input.from <= to ? input.from : to;
  return { from, to };
}

type SessionDb = Awaited<ReturnType<typeof createSessionClient>>;

type SubmissionValuesRow = {
  reporting_date: string;
  campaign: string;
  values: Record<string, string | number>;
};

export type MyStatsTeam = {
  teamId: string;
  templateId: string;
  /** The template's own name ("Daily Calls", "Events") — numbers never mix across two. */
  templateName: string;
  /** Only this template's `showOnHome` fields, in template order. */
  fields: StatsField[];
  submittedToday: boolean;
  campaigns: MyStatsCampaignSummary[];
  /** An event's own dates, when it has them. */
  event: { startDate: string | null; endDate: string | null } | null;
  /** The leads given to me for this event and how far I've got (all its days so far). */
  lead: StatsLeadSummary | null;
  /** Who gave me these leads (the HOD who saved them). */
  leadsGivenBy: string | null;
};

/**
 * This person's own Home "My Stats": one entry per team they submit stats for (their
 * main team, any extra team, or a team they're HOD of — usually just one), reading
 * only their own `stats_submissions` rows (RLS already limits this to `employee_id =
 * me` unless they're also the HOD or a company-wide role, which this still only reads
 * their own rows for — a teammate's numbers are the HOD's own "Team Stats", not this).
 */
export async function loadMyStats(
  actor: CurrentEmployee,
  range: MyStatsRange,
): Promise<MyStatsTeam[]> {
  const teamIds = [...new Set([...actor.teamIds, ...actor.leadTeamIds])].filter((id) =>
    canSubmitStatsFor(actor, id),
  );
  if (teamIds.length === 0) return [];

  const supabase = await createSessionClient();
  const { data: templateRows } = await supabase
    .from("stats_templates")
    .select(TEMPLATE_COLUMNS)
    .in("team_id", teamIds)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  const templates = (
    await withCurrentVersions(supabase, (templateRows ?? []) as TemplateRow[])
  ).filter((t) => isStatsCaller(t, actor.id));
  if (templates.length === 0) return [];

  const today = istDate();
  // "custom" is a Team Stats-only range (owner, 2026-12-11) — "My Stats" never sends
  // it, but this keeps the shared MyStatsRange type without a runtime crash if it did.
  const from = rangeFrom(
    range === "custom" || range === "event" || range === "all" ? "today" : range,
    today,
  );

  // Leads given to me, per template (owner, 2026-12-12: "show the total leads assigned
  // to me for this event").
  const { data: myAllotments } = await supabase
    .from("stats_lead_allotments")
    .select("template_id, leads, updated_by")
    .eq("employee_id", actor.id)
    .in(
      "template_id",
      templates.map((t) => t.id),
    );
  const myLeads = new Map(
    (myAllotments ?? []).map((r) => [r.template_id as string, r.leads as number]),
  );
  // Who gave them (Sagar or Rahul), shown as "Given by …".
  const giverIds = [...new Set((myAllotments ?? []).map((r) => r.updated_by as string))];
  const { data: givers } = giverIds.length
    ? await supabase.from("employees").select("id, name").in("id", giverIds)
    : { data: [] };
  const giverName = new Map((givers ?? []).map((g) => [g.id as string, g.name as string]));
  const leadsGivenBy = new Map(
    (myAllotments ?? []).map((r) => [
      r.template_id as string,
      giverName.get(r.updated_by as string) ?? null,
    ]),
  );

  const results: MyStatsTeam[] = [];
  for (const template of templates) {
    const homeFields = [
      ...template.fields.filter((f) => f.showOnHome),
      ...calculatedAsColumns(template.calculatedFields),
    ];

    const { data: subs } = await supabase
      .from("stats_submissions")
      .select("reporting_date, campaign, values")
      .eq("employee_id", actor.id)
      .eq("template_id", template.id)
      .gte("reporting_date", from)
      .lte("reporting_date", today);
    const rows = (subs ?? []) as SubmissionValuesRow[];

    let lead: StatsLeadSummary | null = null;
    const leads = myLeads.get(template.id);
    if (leads) {
      // Calls made / converted count every day of the event so far, not just the range.
      const { data: everyDay } = await supabase
        .from("stats_submissions")
        .select("values")
        .eq("employee_id", actor.id)
        .eq("template_id", template.id)
        .lte("reporting_date", today);
      const mine = effectiveLeadFields(template);
      const keys = [mine.callsField ?? "calls_done", mine.convertedField ?? "paid"];
      // A field the template really has starts at 0 ("nothing sent yet" = 0 calls).
      const totals: Record<string, number> = Object.fromEntries(
        keys.filter((k) => template.fields.some((f) => f.key === k)).map((k) => [k, 0]),
      );
      for (const r of (everyDay ?? []) as { values: Record<string, string | number> }[]) {
        for (const k of keys) {
          const v = Number(r.values[k]);
          if (r.values[k] !== undefined && Number.isFinite(v)) totals[k] = (totals[k] ?? 0) + v;
        }
      }
      lead = leadSummary(leads, totals, mine);
    }

    results.push({
      teamId: template.teamId,
      templateId: template.id,
      templateName: template.name,
      event:
        template.startDate || template.endDate
          ? { startDate: template.startDate, endDate: template.endDate }
          : null,
      lead,
      leadsGivenBy: leadsGivenBy.get(template.id) ?? null,
      fields: homeFields,
      submittedToday: rows.some((r) => r.reporting_date === today),
      campaigns: aggregateMyStats(
        template.fields,
        rows.map((r) => ({
          reportingDate: r.reporting_date,
          campaign: r.campaign,
          values: r.values,
        })),
        template.calculatedFields,
      ),
    });
  }
  return results;
}

export type TeamStatsEmployee = {
  employeeId: string;
  submittedToday: boolean;
  /** Marked "On leave" by the HOD for today / for this many days in range. */
  onLeaveToday: boolean;
  leaveDays: number;
  /** Days in range this person sent stats for. */
  daysSent: number;
  campaigns: MyStatsCampaignSummary[];
  /** Leads given for this template, calls made / pending and conversion — only when
   * the template has leads set (an event template). */
  lead: StatsLeadSummary | null;
};

export type StatsEntry = {
  submissionId: string;
  employeeId: string;
  reportingDate: string;
  campaign: string;
  /** Every typed-in column with a value, then every formula column, in template order. */
  cells: { key: string; label: string; value: string; calculated: boolean }[];
  /** Photos sent with these stats (Submit Stats → Add photos). */
  photos: { id: string; name: string }[];
};

export type TeamStats = {
  teamId: string;
  /** The template these numbers are for, and every active one the team has (a picker). */
  templateId: string;
  templates: { id: string; name: string; archived: boolean }[];
  /** Only this template's `showOnHome` fields, in template order. */
  fields: StatsField[];
  /** Every campaign seen in range (`""` stands for "no campaign"), for a filter. */
  campaigns: string[];
  /** The whole team's numbers, rolled up the same way as one person's. */
  consolidated: MyStatsCampaignSummary[];
  /** One row per team member in `rosterIds`, even one who hasn't submitted at all. */
  employees: TeamStatsEmployee[];
  /** The viewer checks and approves this team's stats (its HOD, the Super Admin). */
  reviewer: boolean;
  /** Not a reviewer (Management): only days the HOD has approved are counted. */
  approvedOnly: boolean;
  /** Reviewer only: days in range with stats sent but not approved yet, newest first. */
  waitingDates: string[];
  /** The template's own event dates, when it has them (offers "Whole event"). */
  event: { startDate: string | null; endDate: string | null } | null;
  /** The whole team's (or the one picked person's) leads picture, all days so far. */
  lead: StatsLeadSummary | null;
  /** Which fields count calls made / converted (`effectiveLeadFields`). */
  leadFields: StatsLeadFields;
  /** The days counted (India dates) and how many of them had stats sent. */
  from: string;
  to: string;
  daysReported: number;
  /** Every entry sent in range, newest first (owner, 2026-12-18, Ads: "a complete
   *  scenario" on Home) — each with all its numbers, its worked-out columns and the
   *  photos sent with it. */
  entries: StatsEntry[];
  /** The template's formula columns (CPL, ROAS…), so a report can work them out for
   *  any total it shows. */
  formulas: StatsCalculatedField[];
  /** The template itself, for a report's heading. */
  meta: {
    name: string;
    frequency: StatsTemplate["frequency"];
    startDate: string | null;
    endDate: string | null;
    startTime: string | null;
    endTime: string | null;
    deadlineTime: string | null;
    status: StatsTemplateStatus;
    callerCount: number;
    archived: boolean;
  };
};

/**
 * The HOD's (or company-wide viewer's) own Home "Team Stats": the whole team's numbers
 * and an employee-wise breakdown, for everyone `canSeeTeamStats` already allows — never
 * a plain team member, who only ever sees their own rows (`loadMyStats`). `rosterIds`
 * is the team's active, non-hidden members (the caller already has this from the
 * directory it loaded for Home) — every one of them gets a row, so a team member who
 * hasn't submitted at all still shows up, not just the ones who have.
 * Management (anyone who isn't the team's HOD or the Super Admin) sees only days the
 * HOD has approved (owner, 2026-12-12: "before going live Sagar must approve").
 */
export async function loadTeamStats(
  actor: CurrentEmployee,
  teamId: string,
  rangeInput: StatsRangeInput,
  rosterIds: string[],
  /** Narrow to one roster member (owner, 2026-12-11: "select any person from
   * selected team") — both tabs then show just that person's own numbers. */
  employeeId?: string | null,
  /** Which of the team's templates; its first (oldest) active one when not given or
   * not one of the team's own. */
  templateId?: string | null,
  /** A report: every field, not just the ones shown on Home. */
  opts: { allFields?: boolean } = {},
): Promise<TeamStats | null> {
  if (!uuid.safeParse(teamId).success) return null;
  if (!canSeeTeamStats(actor, teamId)) return null;

  const supabase = await createSessionClient();
  // Archived templates too: stats already received under one are never lost from view
  // (owner, 2026-12-12) — the default is still the team's first active template.
  const templates = await loadStatsTemplates(teamId, { includeArchived: true });
  const template =
    templates.find((t) => t.id === templateId) ??
    templates.find((t) => !t.archived) ??
    templates[0];
  if (!template) return null;
  const homeFields = [
    ...(opts.allFields ? template.fields : template.fields.filter((f) => f.showOnHome)),
    ...calculatedAsColumns(template.calculatedFields),
  ];
  const reviewer = canReviewStats(actor, teamId);

  const today = istDate();
  const { from, to } = resolveStatsRange(rangeInput, today, template);
  // An event with picked callers: only they are expected (owner, 2026-12-12).
  if (template.callerIds.length > 0) rosterIds = template.callerIds;
  const [allotments, approvedDates, leaveRows] = await Promise.all([
    loadLeadAllotments(template.id),
    approvedDatesOf(supabase, template.id),
    supabase
      .from("stats_leaves")
      .select("employee_id, leave_date")
      .eq("team_id", teamId)
      .gte("leave_date", from)
      .lte("leave_date", to)
      .is("removed_at", null),
  ]);
  const hasLeads = Object.keys(allotments).length > 0;
  // An event template's Pending / Conversion count every day so far, not just the range.
  const subs = await fetchAll<SubmissionValuesRow & { id: string; employee_id: string }>((a, b) => {
    let q = supabase
      .from("stats_submissions")
      .select("id, employee_id, reporting_date, campaign, values")
      .eq("team_id", teamId)
      .eq("template_id", template.id)
      .lte("reporting_date", to);
    if (!hasLeads) q = q.gte("reporting_date", from);
    return q.order("id").range(a, b);
  });
  const shown = (r: { reporting_date: string }) =>
    reviewer || isStatsDayApproved(r.reporting_date, approvedDates);
  const everyRow = subs.filter(shown);
  const allRows = everyRow.filter((r) => r.reporting_date >= from);
  const rows = employeeId ? allRows.filter((r) => r.employee_id === employeeId) : allRows;
  const roster = employeeId ? rosterIds.filter((id) => id === employeeId) : rosterIds;

  const asRange = (list: SubmissionValuesRow[]) =>
    list.map((r) => ({ reportingDate: r.reporting_date, campaign: r.campaign, values: r.values }));

  const byEmployee = new Map<string, SubmissionValuesRow[]>();
  for (const row of rows) {
    const list = byEmployee.get(row.employee_id) ?? [];
    list.push(row);
    byEmployee.set(row.employee_id, list);
  }

  // Lead totals: plain sums of the "calls made" / "converted" fields over every day.
  const leadFields = effectiveLeadFields(template);
  const leadKeys = [leadFields.callsField ?? "calls_done", leadFields.convertedField ?? "paid"];
  // A lead field the template really has starts at 0, so "nothing sent yet" shows
  // as 0 calls / all leads pending, not as unknown.
  const startTotals = () =>
    Object.fromEntries(
      leadKeys.filter((k) => template.fields.some((f) => f.key === k)).map((k) => [k, 0]),
    ) as Record<string, number>;
  const leadTotals = (list: { values: Record<string, string | number> }[]) => {
    const totals = startTotals();
    for (const r of list) {
      for (const k of leadKeys) {
        const v = Number(r.values[k]);
        if (r.values[k] !== undefined && Number.isFinite(v)) totals[k] = (totals[k] ?? 0) + v;
      }
    }
    return totals;
  };
  const leadFor = (ids: string[]) => {
    if (!hasLeads) return null;
    const leads = ids.reduce((sum, id) => sum + (allotments[id] ?? 0), 0);
    const idSet = new Set(ids);
    return leadSummary(
      leads,
      leadTotals(everyRow.filter((r) => idSet.has(r.employee_id))),
      leadFields,
    );
  };

  const leaves = (leaveRows.data ?? []) as { employee_id: string; leave_date: string }[];
  const waitingDates = reviewer
    ? [
        ...new Set(
          subs
            .filter(
              (r) =>
                r.reporting_date >= from &&
                r.reporting_date >= STATS_APPROVAL_FROM &&
                !approvedDates.has(r.reporting_date),
            )
            .map((r) => r.reporting_date),
        ),
      ].sort((a, b) => b.localeCompare(a))
    : [];

  return {
    teamId,
    templateId: template.id,
    templates: templates.map((t) => ({ id: t.id, name: t.name, archived: t.archived })),
    fields: homeFields,
    campaigns: [...new Set(allRows.map((r) => r.campaign))].sort(),
    consolidated: aggregateMyStats(template.fields, asRange(rows), template.calculatedFields),
    employees: roster.map((id) => {
      const empRows = byEmployee.get(id) ?? [];
      const myLeaves = leaves.filter((l) => l.employee_id === id);
      return {
        employeeId: id,
        submittedToday: empRows.some((r) => r.reporting_date === today),
        onLeaveToday: myLeaves.some((l) => l.leave_date === today),
        leaveDays: myLeaves.length,
        daysSent: new Set(empRows.map((r) => r.reporting_date)).size,
        campaigns: aggregateMyStats(template.fields, asRange(empRows), template.calculatedFields),
        lead: leadFor([id]),
      };
    }),
    reviewer,
    approvedOnly: !reviewer,
    waitingDates,
    event:
      template.startDate || template.endDate
        ? { startDate: template.startDate, endDate: template.endDate }
        : null,
    lead: leadFor(
      employeeId ? [employeeId] : [...new Set([...rosterIds, ...Object.keys(allotments)])],
    ),
    leadFields,
    // A whole-run report of a template without dates starts at its first day sent.
    from:
      rangeInput.range === "all" && !template.startDate && allRows.length > 0
        ? allRows.reduce((m, r) => (r.reporting_date < m ? r.reporting_date : m), to)
        : from,
    to,
    daysReported: new Set(rows.map((r) => r.reporting_date)).size,
    entries: await statsEntriesOf(actor, template, rows),
    formulas: template.calculatedFields.filter((c) => c.formula),
    meta: {
      name: template.name,
      frequency: template.frequency,
      startDate: template.startDate,
      endDate: template.endDate,
      startTime: template.startTime,
      endTime: template.endTime,
      deadlineTime: template.deadlineTime,
      status: statsTemplateStatus(template, today, istTime()),
      callerCount: template.callerIds.length,
      archived: template.archived,
    },
  };
}

/** Ids in groups of 150, so a long list never makes one request too long. */
function chunks<T>(list: T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * The entries behind Team Stats, one per submission, with the photos the sender
 * attached. Photos are ordinary chat photos sent as replies to the stats card (see
 * SubmitStatsSheet), so they live in the chat like any photo; read here with the
 * service client because a Manager may not be in that chat — the caller has already
 * checked `canSeeTeamStats`.
 */
async function statsEntriesOf(
  actor: CurrentEmployee,
  template: StatsTemplate,
  rows: (SubmissionValuesRow & { id: string; employee_id: string })[],
): Promise<StatsEntry[]> {
  if (rows.length === 0) return [];
  const db = createServiceClient(actor.id);
  // Submission → its card messages → photo replies from the same person.
  const cardRows: { message_id: string; submission_id: string }[] = [];
  for (const ids of chunks(rows.map((r) => r.id))) {
    const { data } = await db
      .from("stats_submission_cards")
      .select("message_id, submission_id")
      .in("submission_id", ids);
    cardRows.push(...((data ?? []) as typeof cardRows));
  }
  const submissionOfCard = new Map(cardRows.map((c) => [c.message_id, c.submission_id]));
  const photoRows: { reply_to: string; sender_id: string; file_id: string }[] = [];
  for (const ids of chunks([...submissionOfCard.keys()])) {
    const { data } = await db
      .from("messages")
      .select("reply_to, sender_id, file_id")
      .in("reply_to", ids)
      .not("file_id", "is", null)
      .is("deleted_at", null)
      .order("created_at");
    photoRows.push(...((data ?? []) as typeof photoRows));
  }
  const fileInfo = new Map<string, { name: string; mime: string }>();
  for (const ids of chunks([...new Set(photoRows.map((p) => p.file_id))])) {
    const { data } = await db
      .from("files")
      .select("id, name, mime")
      .in("id", ids)
      .is("archived_at", null);
    for (const f of (data ?? []) as { id: string; name: string; mime: string }[]) {
      fileInfo.set(f.id, { name: f.name, mime: f.mime });
    }
  }
  const senderOf = new Map(rows.map((r) => [r.id, r.employee_id]));
  const photosOf = new Map<string, { id: string; name: string }[]>();
  for (const p of photoRows) {
    const submissionId = submissionOfCard.get(p.reply_to);
    const file = fileInfo.get(p.file_id);
    if (!submissionId || !file || !file.mime.startsWith("image/")) continue;
    if (senderOf.get(submissionId) !== p.sender_id) continue;
    const list = photosOf.get(submissionId) ?? [];
    if (!list.some((x) => x.id === p.file_id)) list.push({ id: p.file_id, name: file.name });
    photosOf.set(submissionId, list);
  }

  return [...rows]
    .sort(
      (a, b) =>
        b.reporting_date.localeCompare(a.reporting_date) || a.campaign.localeCompare(b.campaign),
    )
    .map((r) => ({
      submissionId: r.id,
      employeeId: r.employee_id,
      reportingDate: r.reporting_date,
      campaign: r.campaign,
      cells: statsEntryCells(template.fields, template.calculatedFields, r.values),
      photos: photosOf.get(r.id) ?? [],
    }));
}

/**
 * A photo sent with stats, opened from Home → Team Stats: only for someone who may see
 * that team's stats, and only a photo that really is a reply to a stats card by the
 * person who sent the stats. Returns the file's storage path and name, or null.
 */
export async function statsPhotoFile(
  actor: CurrentEmployee,
  fileId: string,
): Promise<{ path: string; name: string } | null> {
  if (!uuid.safeParse(fileId).success) return null;
  const db = createServiceClient(actor.id);
  const { data: messages } = await db
    .from("messages")
    .select("reply_to, sender_id")
    .eq("file_id", fileId)
    .not("reply_to", "is", null)
    .is("deleted_at", null);
  for (const m of (messages ?? []) as { reply_to: string; sender_id: string }[]) {
    const { data: card } = await db
      .from("stats_submission_cards")
      .select("team_id, created_by")
      .eq("message_id", m.reply_to)
      .maybeSingle<{ team_id: string; created_by: string }>();
    if (!card || card.created_by !== m.sender_id || !canSeeTeamStats(actor, card.team_id)) {
      continue;
    }
    const { data: file } = await db
      .from("files")
      .select("storage_path, name, provider, archived_at")
      .eq("id", fileId)
      .maybeSingle<{
        storage_path: string | null;
        name: string;
        provider: string;
        archived_at: string | null;
      }>();
    if (!file?.storage_path || file.provider !== "supabase" || file.archived_at) return null;
    return { path: file.storage_path, name: file.name };
  }
  return null;
}

/**
 * Saves one of a team's reporting templates (its name, fields, campaigns, frequency and
 * deadline) as a brand-new version — the HOD, the Manager, or an Admin. `templateId:
 * null` makes a new template for the team instead (a team may have several, owner
 * 2026-12-12). Always saves exactly what it's given; returns the template's id.
 */
export async function saveStatsTemplate(
  actor: CurrentEmployee,
  teamId: string,
  templateId: string | null,
  raw: unknown,
): Promise<StatsResult> {
  if (!uuid.safeParse(teamId).success) return { ok: false, error: "notFound" };
  if (templateId !== null && !uuid.safeParse(templateId).success) {
    return { ok: false, error: "notFound" };
  }
  if (!canManageStatsTemplate(actor, teamId)) return { ok: false, error: "notAllowed" };
  const parsed = statsTemplateSetupSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "setupInvalid" };
  const input = parsed.data;
  const keys = input.fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) return { ok: false, error: "setupInvalid" };
  if (input.fields.some((f) => f.type === "choice" && !(f.options ?? []).length)) {
    return { ok: false, error: "setupInvalid" };
  }
  // The 3-field limit is for the short calling card; a formula template (Ads) picks
  // freely what its summary shows (owner, 2026-12-22).
  if (
    !isFormulaTemplate(input.calculatedFields) &&
    input.fields.filter((f) => f.showOnChatSummary).length > 3
  ) {
    return { ok: false, error: "setupInvalid" };
  }
  const knownKey = (k: string) => keys.includes(k);
  const rulesOk = input.validationRules.every((r) =>
    r.kind === "max"
      ? knownKey(r.field) && knownKey(r.mustNotExceed)
      : r.fields.every(knownKey) && knownKey(r.total),
  );
  if (!rulesOk) return { ok: false, error: "setupInvalid" };
  // Each formula may use the template's columns and the calculated columns above it.
  const calcKeys = input.calculatedFields.map((c) => c.key);
  if (new Set([...keys, ...calcKeys]).size !== keys.length + calcKeys.length) {
    return { ok: false, error: "setupInvalid" };
  }
  if (
    !input.calculatedFields.every(
      (c, i) => unknownFormulaKeys(c, keys, calcKeys.slice(0, i))?.length === 0,
    )
  ) {
    return { ok: false, error: "setupInvalid" };
  }
  const { callsField, convertedField } = input.leadFields;
  if ((callsField && !knownKey(callsField)) || (convertedField && !knownKey(convertedField))) {
    return { ok: false, error: "setupInvalid" };
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    return { ok: false, error: "setupInvalid" };
  }
  const db = createServiceClient(actor.id);
  if (input.callerIds.length > 0) {
    const members = await teamMemberIds(db, teamId);
    if (!input.callerIds.every((id) => members.has(id)))
      return { ok: false, error: "setupInvalid" };
  }
  // An existing template must belong to this team (never edit another team's by id).
  const { data: existing } = templateId
    ? await db
        .from("stats_templates")
        .select("id, current_version")
        .eq("id", templateId)
        .eq("team_id", teamId)
        .maybeSingle<{ id: string; current_version: number }>()
    : { data: null };
  if (templateId && !existing) return { ok: false, error: "notFound" };

  const savedId =
    existing?.id ??
    (await (async () => {
      const { data, error } = await db
        .from("stats_templates")
        .insert({ team_id: teamId, current_version: 1, created_by: actor.id })
        .select("id")
        .single<{ id: string }>();
      if (error || !data) {
        console.error("Could not create stats template:", error?.message);
        return null;
      }
      return data.id;
    })());
  if (!savedId) return { ok: false, error: "generic" };

  const nextVersion = (existing?.current_version ?? 0) + 1;
  const { error: versionError } = await db.from("stats_template_versions").insert({
    template_id: savedId,
    version: nextVersion,
    name: input.name,
    fields: input.fields,
    campaigns: input.campaigns,
    // The column allows only daily / weekly; the real frequency is in lead_fields.
    frequency: input.frequency === "monthly" ? "weekly" : input.frequency,
    deadline_time: input.deadlineTime,
    validation_rules: input.validationRules,
    calculated_fields: input.calculatedFields,
    lead_fields: {
      ...input.leadFields,
      // A time only means something on a day: no start / end day, no time.
      startTime: input.startDate ? input.startTime : null,
      endTime: input.endDate ? input.endTime : null,
      frequency: input.frequency,
      askTime: input.askTime,
      autoApproveTime: input.autoApproveTime,
      note: input.note,
    },
    starts_on: input.startDate,
    ends_on: input.endDate,
    caller_ids: [...new Set(input.callerIds)],
    created_by: actor.id,
  });
  if (versionError) {
    console.error("Could not save stats template version:", versionError.message);
    return { ok: false, error: "generic" };
  }

  if (existing) {
    const { error } = await db
      .from("stats_templates")
      .update({ current_version: nextVersion })
      .eq("id", savedId);
    if (error) {
      console.error("Could not advance stats template version:", error.message);
      return { ok: false, error: "generic" };
    }
  }
  return { ok: true, id: savedId };
}

/** Archives (hides from Submit Stats and the template list) or restores one template.
 * Never deletes it: its past submissions stay readable. Same people as saving one. */
export async function setStatsTemplateArchived(
  actor: CurrentEmployee,
  templateId: string,
  archived: boolean,
): Promise<StatsResult> {
  if (!uuid.safeParse(templateId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: template } = await db
    .from("stats_templates")
    .select("id, team_id")
    .eq("id", templateId)
    .maybeSingle<{ id: string; team_id: string }>();
  if (!template) return { ok: false, error: "notFound" };
  if (!canManageStatsTemplate(actor, template.team_id)) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("stats_templates")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", templateId);
  if (error) {
    console.error("Could not archive stats template:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: templateId };
}

// ---------------------------------------------------------------------------
// Submit Stats (Part 2)
// ---------------------------------------------------------------------------

type Db = ReturnType<typeof createServiceClient>;

async function isMember(db: Db, conversationId: string, employeeId: string) {
  const { data } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .eq("employee_id", employeeId)
    .is("left_at", null)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Submits (or corrects) one day's stats report for a team chat, against that team's
 * current template. One row per employee + template + reporting date + campaign is
 * the living source of truth (an upsert, so a correction can never double-count); the
 * chat itself always gets a brand-new message/card, never an edit of an old one — a
 * plain, immutable record of "submitted" or "corrected", like a poll's own message.
 */
export async function submitStats(
  actor: CurrentEmployee,
  conversationId: string,
  raw: unknown,
): Promise<StatsResult> {
  if (!uuid.safeParse(conversationId).success) return { ok: false, error: "notFound" };
  const parsed = statsSubmissionInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  const input = parsed.data;
  if (input.reportingDate > istDate()) return { ok: false, error: "dateInvalid" };

  const db = createServiceClient(actor.id);
  const { data: conversation } = await db
    .from("conversations")
    .select("id, kind, team_id")
    .eq("id", conversationId)
    .maybeSingle<{ id: string; kind: string; team_id: string | null }>();
  if (!conversation || (conversation.kind !== "team" && conversation.kind !== "group")) {
    return { ok: false, error: "notFound" };
  }
  if (!(await isMember(db, conversationId, actor.id))) return { ok: false, error: "notFound" };
  // A team's own chat submits for that team; any other group (a custom group, "All
  // HODs") isn't tied to one, so the submitter said which team in the form. Someone on
  // two teams (owner, 2026-12-18: Mitali, Ads + Sales) may also pick their other team
  // in a team chat — only a team they're really on.
  const ownOtherTeam =
    conversation.team_id !== null &&
    input.teamId &&
    input.teamId !== conversation.team_id &&
    (actor.teamIds.includes(input.teamId) || actor.leadTeamIds.includes(input.teamId));
  const teamId = ownOtherTeam ? input.teamId : (conversation.team_id ?? input.teamId);
  if (!teamId) return { ok: false, error: "notFound" };
  if (!canSubmitStatsFor(actor, teamId)) return { ok: false, error: "notAllowed" };

  // The template the person picked — it must be one of this team's active ones. With no
  // pick (an older open form), the team's only template is used if it has just one.
  let templateQuery = db
    .from("stats_templates")
    .select("id, current_version")
    .eq("team_id", teamId)
    .is("archived_at", null);
  if (input.templateId) templateQuery = templateQuery.eq("id", input.templateId);
  const { data: templateRows } = await templateQuery.limit(2);
  if (!templateRows || templateRows.length !== 1) return { ok: false, error: "templateMissing" };
  const templateRow = templateRows[0] as { id: string; current_version: number };
  const { data: versionRow } = await db
    .from("stats_template_versions")
    .select(
      "version, name, fields, campaigns, validation_rules, calculated_fields, lead_fields, starts_on, ends_on, caller_ids",
    )
    .eq("template_id", templateRow.id)
    .eq("version", templateRow.current_version)
    .maybeSingle<{
      version: number;
      name: string;
      fields: unknown;
      campaigns: unknown;
      validation_rules: unknown;
      calculated_fields: unknown;
      starts_on: string | null;
      ends_on: string | null;
      lead_fields: unknown;
      caller_ids: string[] | null;
    }>();
  const fields = statsFieldsSchema.safeParse(versionRow?.fields);
  const campaigns = statsCampaignsSchema.safeParse(versionRow?.campaigns);
  const validationRules = statsValidationRulesSchema.safeParse(versionRow?.validation_rules);
  const calculatedFields = statsCalculatedFieldsSchema.safeParse(versionRow?.calculated_fields);
  if (
    !versionRow ||
    !fields.success ||
    !campaigns.success ||
    !validationRules.success ||
    !calculatedFields.success
  ) {
    return { ok: false, error: "templateMissing" };
  }

  // An event: only its picked callers send it (the Super Admin may too), and only for
  // one of its own days (owner, 2026-12-12).
  if (
    actor.accessLevel !== "SUPER_ADMIN" &&
    !isStatsCaller({ callerIds: versionRow.caller_ids ?? [] }, actor.id)
  ) {
    return { ok: false, error: "notCaller" };
  }
  const event = { startDate: versionRow.starts_on, endDate: versionRow.ends_on };
  if (!inStatsEvent(event, input.reportingDate)) return { ok: false, error: "outsideEvent" };
  // Past its end moment (or not started yet) it is gone from Submit Stats for everyone
  // (owner, 2026-12-16); the HOD can still correct a day from Review.
  const window = { ...event, ...timesOf(versionRow.lead_fields) };
  if (!statsTemplateOpen(window, istDate(), istTime())) {
    return { ok: false, error: "templateClosed" };
  }

  // Once the HOD has approved a day, it is final for Management: changing it means the
  // HOD reopening it first (owner, 2026-12-12).
  if (await isDayLocked(db, templateRow.id, input.reportingDate)) {
    return { ok: false, error: "dayApproved" };
  }

  const campaign = campaigns.data.length > 0 ? input.campaign : "";
  if (campaigns.data.length > 0 && !campaigns.data.includes(campaign)) {
    return { ok: false, error: "campaignInvalid" };
  }

  const cleaned = cleanStatsValues(fields.data, input.values);
  if (!cleaned.ok) return { ok: false, error: "valueInvalid", field: cleaned.field };
  const missing = missingRequiredField(fields.data, cleaned.values);
  if (missing) return { ok: false, error: "requiredMissing", field: missing };
  const broken = validateStatsRules(validationRules.data, cleaned.values);
  if (broken) return { ok: false, error: "ruleViolation", field: broken.field };

  const { data: existing } = await db
    .from("stats_submissions")
    .select("id")
    .eq("employee_id", actor.id)
    .eq("template_id", templateRow.id)
    .eq("reporting_date", input.reportingDate)
    .eq("campaign", campaign)
    .maybeSingle<{ id: string }>();
  const isCorrection = Boolean(existing);

  const { data: submission, error: submissionError } = await db
    .from("stats_submissions")
    .upsert(
      {
        team_id: teamId,
        template_id: templateRow.id,
        template_version: versionRow.version,
        employee_id: actor.id,
        reporting_date: input.reportingDate,
        campaign,
        values: cleaned.values,
        created_by: actor.id,
      },
      { onConflict: "employee_id, template_id, reporting_date, campaign" },
    )
    .select("id")
    .single<{ id: string }>();
  if (submissionError || !submission) {
    console.error("Could not save stats submission:", submissionError?.message);
    return { ok: false, error: "generic" };
  }

  // The chat bubble's own visible text comes entirely from the StatsMessage card
  // below it (chat-view.tsx skips rendering `body` for kind: "stats"); this text
  // only backs the chat list's preview line, search and notifications — kept short,
  // not shown twice.
  const { data: message, error: messageError } = await db
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: actor.id,
      body: `📊 ${versionRow.name}${campaign ? ` · ${campaign}` : ""} · ${input.reportingDate}`,
      kind: "stats",
    })
    .select("id")
    .single<{ id: string }>();
  if (messageError || !message) {
    console.error("Could not post stats message:", messageError?.message);
    return { ok: false, error: "generic" };
  }

  const { error: cardError } = await db.from("stats_submission_cards").insert({
    message_id: message.id,
    submission_id: submission.id,
    conversation_id: conversationId,
    team_id: teamId,
    template_name: versionRow.name,
    reporting_date: input.reportingDate,
    campaign,
    is_correction: isCorrection,
    values: statsCardSnapshotFor(fields.data, calculatedFields.data, cleaned.values),
    created_by: actor.id,
  });
  if (cardError) {
    console.error("Could not save stats card:", cardError.message);
    return { ok: false, error: "generic" };
  }

  await markRead(actor, conversationId);
  const { data: memberRows } = await db
    .from("conversation_members")
    .select("employee_id")
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  const memberIds = (memberRows ?? []).map((m) => m.employee_id as string);
  await alertChat(actor, conversation.kind, conversationId, "stats", memberIds, [], null);

  return { ok: true, id: message.id };
}

// ---------------------------------------------------------------------------
// Event leads, "On leave" and the HOD's daily approval (owner, 2026-12-12)
// ---------------------------------------------------------------------------

/** True when the HOD has approved this template's day (and not reopened it) — it is
 * final for Management, so nobody may change its numbers until it is reopened. Days
 * from before approvals existed are never locked. */
async function isDayLocked(db: Db, templateId: string, date: string): Promise<boolean> {
  if (date < STATS_APPROVAL_FROM) return false;
  const { data } = await db
    .from("stats_day_approvals")
    .select("id")
    .eq("template_id", templateId)
    .eq("reporting_date", date)
    .is("reopened_at", null)
    .maybeSingle();
  return Boolean(data);
}

/** Every day of this template the HOD has approved (and not reopened since). */
async function approvedDatesOf(db: SessionDb | Db, templateId: string): Promise<Set<string>> {
  const { data } = await db
    .from("stats_day_approvals")
    .select("reporting_date")
    .eq("template_id", templateId)
    .is("reopened_at", null);
  return new Set((data ?? []).map((r) => r.reporting_date as string));
}

/** The active people of a team: main team, extra team or its HOD. */
async function teamMemberIds(db: Db, teamId: string): Promise<Set<string>> {
  const [main, extra, leads] = await Promise.all([
    db.from("employees").select("id").eq("main_team_id", teamId).eq("active", true),
    db.from("employee_teams").select("employee_id").eq("team_id", teamId).is("removed_at", null),
    db.from("team_leads").select("employee_id").eq("team_id", teamId).is("removed_at", null),
  ]);
  return new Set([
    ...(main.data ?? []).map((r) => r.id as string),
    ...(extra.data ?? []).map((r) => r.employee_id as string),
    ...(leads.data ?? []).map((r) => r.employee_id as string),
  ]);
}

async function logReview(
  db: Db,
  row: {
    team_id: string;
    template_id?: string | null;
    employee_id?: string | null;
    reporting_date?: string | null;
    action: "approved" | "reopened" | "on_leave" | "leave_removed" | "leads_set";
    detail?: string | null;
    actor_id: string;
  },
) {
  const { error } = await db.from("stats_review_log").insert(row);
  if (error) console.error("Could not write stats review log:", error.message);
}

async function templateTeam(
  db: Db,
  templateId: string,
): Promise<{ id: string; team_id: string; current_version: number } | null> {
  if (!uuid.safeParse(templateId).success) return null;
  const { data } = await db
    .from("stats_templates")
    .select("id, team_id, current_version")
    .eq("id", templateId)
    .maybeSingle<{ id: string; team_id: string; current_version: number }>();
  return data ?? null;
}

/** Leads given to each caller for one template: employee id → leads. */
/** How many stats were ever sent against a template (0 = it may be deleted forever). */
export async function countStatsSent(templateId: string): Promise<number> {
  const supabase = await createSessionClient();
  const { count } = await supabase
    .from("stats_submissions")
    .select("id", { count: "exact", head: true })
    .eq("template_id", templateId);
  return count ?? 0;
}

export async function loadLeadAllotments(templateId: string): Promise<Record<string, number>> {
  if (!uuid.safeParse(templateId).success) return {};
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("stats_lead_allotments")
    .select("employee_id, leads")
    .eq("template_id", templateId);
  return Object.fromEntries((data ?? []).map((r) => [r.employee_id as string, r.leads as number]));
}

const leadEntriesSchema = z
  .array(z.object({ employeeId: z.uuid(), leads: z.number().int().min(0).max(1_000_000) }))
  .max(300);

/** Sets how many leads each caller was given for an event template (the HOD or Super
 * Admin). Never deletes: taking someone off means 0 leads. */
export async function saveLeadAllotments(
  actor: CurrentEmployee,
  templateId: string,
  raw: unknown,
): Promise<StatsResult> {
  const parsed = leadEntriesSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "valueInvalid" };
  const db = createServiceClient(actor.id);
  const template = await templateTeam(db, templateId);
  if (!template) return { ok: false, error: "notFound" };
  if (!canReviewStats(actor, template.team_id)) return { ok: false, error: "notAllowed" };
  const members = await teamMemberIds(db, template.team_id);
  if (!parsed.data.every((e) => members.has(e.employeeId))) return { ok: false, error: "notFound" };

  const { data: existingRows } = await db
    .from("stats_lead_allotments")
    .select("employee_id, leads")
    .eq("template_id", templateId);
  const existing = new Map(
    (existingRows ?? []).map((r) => [r.employee_id as string, r.leads as number]),
  );
  const changed = parsed.data.filter(
    (e) => (existing.get(e.employeeId) ?? (e.leads === 0 ? 0 : -1)) !== e.leads,
  );
  if (changed.length === 0) return { ok: true, id: templateId };

  const { error } = await db.from("stats_lead_allotments").upsert(
    changed.map((e) => ({
      template_id: templateId,
      employee_id: e.employeeId,
      leads: e.leads,
      updated_by: actor.id,
    })),
    { onConflict: "template_id, employee_id" },
  );
  if (error) {
    console.error("Could not save lead allotments:", error.message);
    return { ok: false, error: "generic" };
  }
  for (const e of changed) {
    await logReview(db, {
      team_id: template.team_id,
      template_id: templateId,
      employee_id: e.employeeId,
      action: "leads_set",
      detail: String(e.leads),
      actor_id: actor.id,
    });
  }
  return { ok: true, id: templateId };
}

export type StatsDayReviewRow = {
  employeeId: string;
  /** null = nothing sent for this day/campaign yet. */
  values: Record<string, string | number> | null;
  onLeave: boolean;
  leads: number | null;
};

export type StatsDayReview = {
  teamId: string;
  template: StatsTemplate;
  templates: { id: string; name: string; archived: boolean }[];
  date: string;
  campaign: string;
  approval: { approvedBy: string; approvedAt: string } | null;
  /** Approved and not reopened: numbers can't change until it is reopened. */
  locked: boolean;
  /** From before approvals existed: already shared, nothing to approve. */
  preApproval: boolean;
  rows: StatsDayReviewRow[];
};

/**
 * One team + template + day for its HOD (or the Super Admin) to check, correct, mark
 * leave and approve: a row for every person on the team's roster, even one who sent
 * nothing (owner, 2026-12-12, from Sagar's own call report: "NOT REPORTED" / "ON LEAVE").
 */
export async function loadStatsDayReview(
  actor: CurrentEmployee,
  teamId: string,
  templateId: string | null,
  date: string,
  campaignInput: string | null,
  rosterIds: string[],
): Promise<StatsDayReview | null> {
  if (!uuid.safeParse(teamId).success || !DATE_RE.test(date)) return null;
  if (!canReviewStats(actor, teamId)) return null;
  const templates = await loadStatsTemplates(teamId, { includeArchived: true });
  const template =
    templates.find((t) => t.id === templateId) ??
    templates.find((t) => !t.archived) ??
    templates[0];
  if (!template) return null;
  // An event's review stays on its own days, and lists only its picked callers.
  if (template.startDate && date < template.startDate) date = template.startDate;
  if (template.endDate && date > template.endDate) date = template.endDate;
  if (template.callerIds.length > 0) rosterIds = template.callerIds;
  const campaign =
    template.campaigns.length === 0
      ? ""
      : campaignInput && template.campaigns.includes(campaignInput)
        ? campaignInput
        : template.campaigns[0]!;

  const supabase = await createSessionClient();
  const [subs, leaves, approval, leads] = await Promise.all([
    supabase
      .from("stats_submissions")
      .select("employee_id, values")
      .eq("template_id", template.id)
      .eq("reporting_date", date)
      .eq("campaign", campaign),
    supabase
      .from("stats_leaves")
      .select("employee_id")
      .eq("team_id", teamId)
      .eq("leave_date", date)
      .is("removed_at", null),
    supabase
      .from("stats_day_approvals")
      .select("approved_by, approved_at")
      .eq("template_id", template.id)
      .eq("reporting_date", date)
      .is("reopened_at", null)
      .maybeSingle<{ approved_by: string; approved_at: string }>(),
    loadLeadAllotments(template.id),
  ]);
  const valuesBy = new Map(
    (subs.data ?? []).map((r) => [
      r.employee_id as string,
      r.values as Record<string, string | number>,
    ]),
  );
  const onLeave = new Set((leaves.data ?? []).map((r) => r.employee_id as string));
  // Anyone who sent stats but is no longer on the roster still shows (never hidden).
  const ids = [...new Set([...rosterIds, ...valuesBy.keys()])];
  const preApproval = date < STATS_APPROVAL_FROM;
  return {
    teamId,
    template,
    templates: templates.map((t) => ({ id: t.id, name: t.name, archived: t.archived })),
    date,
    campaign,
    approval: approval.data
      ? { approvedBy: approval.data.approved_by, approvedAt: approval.data.approved_at }
      : null,
    locked: !preApproval && Boolean(approval.data),
    preApproval,
    rows: ids.map((id) => ({
      employeeId: id,
      values: valuesBy.get(id) ?? null,
      onLeave: onLeave.has(id),
      leads: leads[id] ?? null,
    })),
  };
}

const reviewEditSchema = z.object({
  templateId: z.uuid(),
  employeeId: z.uuid(),
  reportingDate: z.string().regex(DATE_RE),
  campaign: z.string().max(60).default(""),
  values: z.record(z.string(), z.union([z.string(), z.number()])),
});

/** The HOD corrects (or fills in) one caller's numbers for a day, before approving it.
 * The history keeps who changed what (the database trigger records the HOD). */
export async function reviewerSaveStats(
  actor: CurrentEmployee,
  raw: unknown,
): Promise<StatsResult> {
  const parsed = reviewEditSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  const input = parsed.data;
  if (input.reportingDate > istDate()) return { ok: false, error: "dateInvalid" };
  const db = createServiceClient(actor.id);
  const template = await templateTeam(db, input.templateId);
  if (!template) return { ok: false, error: "notFound" };
  if (!canReviewStats(actor, template.team_id)) return { ok: false, error: "notAllowed" };
  if (!(await teamMemberIds(db, template.team_id)).has(input.employeeId)) {
    // Someone who has since left the team can still be corrected if they sent stats.
    const { data: had } = await db
      .from("stats_submissions")
      .select("id")
      .eq("template_id", template.id)
      .eq("employee_id", input.employeeId)
      .limit(1);
    if (!had?.length) return { ok: false, error: "notFound" };
  }
  if (await isDayLocked(db, template.id, input.reportingDate)) {
    return { ok: false, error: "dayApproved" };
  }

  const { data: versionRow } = await db
    .from("stats_template_versions")
    .select("version, fields, campaigns, validation_rules, starts_on, ends_on")
    .eq("template_id", template.id)
    .eq("version", template.current_version)
    .maybeSingle<{
      version: number;
      fields: unknown;
      campaigns: unknown;
      validation_rules: unknown;
      starts_on: string | null;
      ends_on: string | null;
    }>();
  const fields = statsFieldsSchema.safeParse(versionRow?.fields);
  const campaigns = statsCampaignsSchema.safeParse(versionRow?.campaigns);
  const rules = statsValidationRulesSchema.safeParse(versionRow?.validation_rules);
  if (!versionRow || !fields.success || !campaigns.success || !rules.success) {
    return { ok: false, error: "templateMissing" };
  }
  const event = { startDate: versionRow.starts_on, endDate: versionRow.ends_on };
  if (!inStatsEvent(event, input.reportingDate)) return { ok: false, error: "outsideEvent" };
  const campaign = campaigns.data.length > 0 ? input.campaign : "";
  if (campaigns.data.length > 0 && !campaigns.data.includes(campaign)) {
    return { ok: false, error: "campaignInvalid" };
  }
  const cleaned = cleanStatsValues(fields.data, input.values);
  if (!cleaned.ok) return { ok: false, error: "valueInvalid", field: cleaned.field };
  const broken = validateStatsRules(rules.data, cleaned.values);
  if (broken) return { ok: false, error: "ruleViolation", field: broken.field };

  const { data: existing } = await db
    .from("stats_submissions")
    .select("id, values")
    .eq("employee_id", input.employeeId)
    .eq("template_id", template.id)
    .eq("reporting_date", input.reportingDate)
    .eq("campaign", campaign)
    .maybeSingle<{ id: string; values: Record<string, string | number> }>();
  // Keep values of fields an older template version had (never silently dropped).
  const kept = Object.fromEntries(
    Object.entries(existing?.values ?? {}).filter(([k]) => !fields.data.some((f) => f.key === k)),
  );
  const { error } = existing
    ? await db
        .from("stats_submissions")
        .update({ values: { ...kept, ...cleaned.values }, template_version: versionRow.version })
        .eq("id", existing.id)
    : await db.from("stats_submissions").insert({
        team_id: template.team_id,
        template_id: template.id,
        template_version: versionRow.version,
        employee_id: input.employeeId,
        reporting_date: input.reportingDate,
        campaign,
        values: cleaned.values,
        created_by: actor.id,
      });
  if (error) {
    console.error("Could not save reviewed stats:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: existing?.id };
}

/** Marks a caller "On leave" for a day (or takes it back) — the team's HOD. */
export async function setStatsLeave(
  actor: CurrentEmployee,
  teamId: string,
  employeeId: string,
  date: string,
  onLeave: boolean,
): Promise<StatsResult> {
  if (!uuid.safeParse(teamId).success || !uuid.safeParse(employeeId).success) {
    return { ok: false, error: "notFound" };
  }
  if (!DATE_RE.test(date) || date > istDate()) return { ok: false, error: "dateInvalid" };
  if (!canReviewStats(actor, teamId)) return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  if (!(await teamMemberIds(db, teamId)).has(employeeId)) return { ok: false, error: "notFound" };

  const { data: existing } = await db
    .from("stats_leaves")
    .select("id, removed_at")
    .eq("team_id", teamId)
    .eq("employee_id", employeeId)
    .eq("leave_date", date)
    .maybeSingle<{ id: string; removed_at: string | null }>();
  if (existing ? (existing.removed_at === null) === onLeave : !onLeave) {
    return { ok: true }; // already as asked
  }
  const { error } = existing
    ? await db
        .from("stats_leaves")
        .update({ removed_at: onLeave ? null : new Date().toISOString(), marked_by: actor.id })
        .eq("id", existing.id)
    : await db.from("stats_leaves").insert({
        team_id: teamId,
        employee_id: employeeId,
        leave_date: date,
        marked_by: actor.id,
      });
  if (error) {
    console.error("Could not save stats leave:", error.message);
    return { ok: false, error: "generic" };
  }
  await logReview(db, {
    team_id: teamId,
    employee_id: employeeId,
    reporting_date: date,
    action: onLeave ? "on_leave" : "leave_removed",
    actor_id: actor.id,
  });
  return { ok: true };
}

/** Approves a template's day (it then shows to Management) or reopens it for changes
 * — the team's HOD or the Super Admin. Never deleted: reopening only marks the row. */
export async function setStatsDayApproved(
  actor: CurrentEmployee,
  templateId: string,
  date: string,
  approve: boolean,
): Promise<StatsResult> {
  if (!DATE_RE.test(date) || date > istDate() || date < STATS_APPROVAL_FROM) {
    return { ok: false, error: "dateInvalid" };
  }
  const db = createServiceClient(actor.id);
  const template = await templateTeam(db, templateId);
  if (!template) return { ok: false, error: "notFound" };
  if (!canReviewStats(actor, template.team_id)) return { ok: false, error: "notAllowed" };
  const now = new Date().toISOString();
  const { error } = approve
    ? await db.from("stats_day_approvals").upsert(
        {
          template_id: templateId,
          reporting_date: date,
          approved_by: actor.id,
          approved_at: now,
          reopened_at: null,
          reopened_by: null,
        },
        { onConflict: "template_id, reporting_date" },
      )
    : await db
        .from("stats_day_approvals")
        .update({ reopened_at: now, reopened_by: actor.id })
        .eq("template_id", templateId)
        .eq("reporting_date", date)
        .is("reopened_at", null);
  if (error) {
    console.error("Could not save stats approval:", error.message);
    return { ok: false, error: "generic" };
  }
  await logReview(db, {
    team_id: template.team_id,
    template_id: templateId,
    reporting_date: date,
    action: approve ? "approved" : "reopened",
    actor_id: actor.id,
  });
  return { ok: true };
}

/** The templates this person may send from Submit Stats for a team: their own (any
 * template without picked callers, or one they were picked for — the Super Admin, any),
 * while it is open: from its start moment until its end moment (owner, 2026-12-16). */
export async function loadSubmittableStatsTemplates(
  actor: CurrentEmployee,
  teamId: string,
): Promise<StatsTemplate[]> {
  const today = istDate();
  const time = istTime();
  return (await loadStatsTemplates(teamId)).filter(
    (t) =>
      (actor.accessLevel === "SUPER_ADMIN" || isStatsCaller(t, actor.id)) &&
      statsTemplateOpen(t, today, time),
  );
}

export type StatsDueReminder = {
  templateId: string;
  /** Who to remind: picked callers with nothing sent today and not on leave. */
  to: string[];
  title: string;
  time: string;
  /** The team's own chat, where Submit Stats is. */
  link: string;
};

/**
 * Event templates whose daily send-by time has passed today (owner, 2026-12-12: "every
 * day that user needs to send stats"), with the picked callers still to send. Only
 * templates with picked callers and a send-by time remind anyone — a plain daily
 * template never started sending reminders by itself.
 */
export async function statsDueReminders(
  db: Db,
  date: string,
  time: string,
): Promise<StatsDueReminder[]> {
  const { data: templateRows } = await db
    .from("stats_templates")
    .select("id, team_id, current_version")
    .is("archived_at", null);
  const templates = (templateRows ?? []) as {
    id: string;
    team_id: string;
    current_version: number;
  }[];
  if (templates.length === 0) return [];
  const { data: versionRows } = await db
    .from("stats_template_versions")
    .select(
      "template_id, version, name, deadline_time, starts_on, ends_on, lead_fields, caller_ids",
    )
    .in(
      "template_id",
      templates.map((t) => t.id),
    );
  const due = templates.flatMap((t) => {
    const v = (versionRows ?? []).find(
      (r) => r.template_id === t.id && r.version === t.current_version,
    ) as
      | {
          name: string;
          deadline_time: string | null;
          starts_on: string | null;
          ends_on: string | null;
          lead_fields: unknown;
          caller_ids: string[] | null;
        }
      | undefined;
    if (!v || !v.deadline_time || !(v.caller_ids ?? []).length) return [];
    if (time < v.deadline_time) return [];
    if (!inStatsEvent({ startDate: v.starts_on, endDate: v.ends_on }, date)) return [];
    // Past its end moment it can't be sent any more: no reminder to send it.
    const window = {
      startDate: v.starts_on,
      endDate: v.ends_on,
      ...timesOf(v.lead_fields),
    };
    if (statsTemplateStatus(window, date, time) === "ended") return [];
    return [{ template: t, version: v }];
  });

  const result: StatsDueReminder[] = [];
  for (const { template, version } of due) {
    const [sent, leaves, chat] = await Promise.all([
      db
        .from("stats_submissions")
        .select("employee_id")
        .eq("template_id", template.id)
        .eq("reporting_date", date),
      db
        .from("stats_leaves")
        .select("employee_id")
        .eq("team_id", template.team_id)
        .eq("leave_date", date)
        .is("removed_at", null),
      db
        .from("conversations")
        .select("id")
        .eq("kind", "team")
        .eq("team_id", template.team_id)
        .limit(1)
        .maybeSingle<{ id: string }>(),
    ]);
    const done = new Set([
      ...(sent.data ?? []).map((r) => r.employee_id as string),
      ...(leaves.data ?? []).map((r) => r.employee_id as string),
    ]);
    result.push({
      templateId: template.id,
      to: (version.caller_ids ?? []).filter((id) => !done.has(id)),
      title: version.name,
      time: version.deadline_time!,
      link: chat.data ? `/messages/${chat.data.id}` : "/messages",
    });
  }
  return result;
}

/** One template's report: every day of its run so far, every field, one row per
 * caller (with names), for Home's "Generate report" and Template history (owner,
 * 2026-12-16: "every template's proper analysis... proper leads and all conversions"). */
export type StatsReport = Omit<TeamStats, "employees"> & {
  employees: (TeamStatsEmployee & { name: string })[];
};

export async function loadStatsReport(
  actor: CurrentEmployee,
  teamId: string,
  templateId: string | null,
  people: {
    id: string;
    name: string;
    active: boolean;
    isHidden: boolean;
    mainTeamId: string | null;
    extraTeamIds: string[];
  }[],
): Promise<StatsReport | null> {
  const rosterIds = people
    .filter(
      (p) =>
        p.active && !p.isHidden && (p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)),
    )
    .map((p) => p.id);
  const data = await loadTeamStats(actor, teamId, { range: "all" }, rosterIds, null, templateId, {
    allFields: true,
  });
  if (!data) return null;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  return {
    ...data,
    employees: data.employees
      .map((e) => ({ ...e, name: nameOf(e.employeeId) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Every live (not archived) template, at its current version — for the timer jobs. */
async function liveTemplates(db: Db): Promise<StatsTemplate[]> {
  const { data } = await db
    .from("stats_templates")
    .select(TEMPLATE_COLUMNS)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  return withCurrentVersions(db as unknown as SessionDb, (data ?? []) as TemplateRow[]);
}

/** Who sends a template: its picked callers, or (none picked) the team's active people. */
async function sendersOf(db: Db, template: StatsTemplate): Promise<string[]> {
  if (template.callerIds.length > 0) return template.callerIds;
  const [{ data: main }, { data: extra }] = await Promise.all([
    db
      .from("employees")
      .select("id")
      .eq("main_team_id", template.teamId)
      .eq("active", true)
      .eq("is_hidden", false),
    db
      .from("employee_teams")
      .select("employee_id, employees!inner(active, is_hidden)")
      .eq("team_id", template.teamId)
      .is("removed_at", null)
      .eq("employees.active", true)
      .eq("employees.is_hidden", false),
  ]);
  return [
    ...new Set([
      ...(main ?? []).map((r) => r.id as string),
      ...(extra ?? []).map((r) => r.employee_id as string),
    ]),
  ];
}

export type StatsAskReminder = {
  templateId: string;
  /** Everyone who sends it, minus who already sent today or is on leave today. */
  to: string[];
  title: string;
  /** The team's own chat, where Submit Stats is. */
  link: string;
};

/**
 * "Submit your stats today" (owner, 2026-12-16): once a template's ask time passes on
 * one of its reporting days (by frequency — daily / weekly / monthly), everyone who
 * sends it and hasn't yet gets an alert. Only while the template is running.
 */
export async function statsAskReminders(
  db: Db,
  date: string,
  time: string,
  calendar: WorkCalendar,
): Promise<StatsAskReminder[]> {
  const due = (await liveTemplates(db)).filter(
    (t) =>
      t.askTime !== null &&
      time >= t.askTime &&
      inStatsEvent(t, date) &&
      statsTemplateOpen(t, date, time) &&
      isStatsAskDay(t, date, calendar),
  );
  const result: StatsAskReminder[] = [];
  for (const template of due) {
    const [senders, sent, leaves, chat] = await Promise.all([
      sendersOf(db, template),
      db
        .from("stats_submissions")
        .select("employee_id")
        .eq("template_id", template.id)
        .eq("reporting_date", date),
      db
        .from("stats_leaves")
        .select("employee_id")
        .eq("team_id", template.teamId)
        .eq("leave_date", date)
        .is("removed_at", null),
      db
        .from("conversations")
        .select("id")
        .eq("kind", "team")
        .eq("team_id", template.teamId)
        .limit(1)
        .maybeSingle<{ id: string }>(),
    ]);
    const done = new Set([
      ...(sent.data ?? []).map((r) => r.employee_id as string),
      ...(leaves.data ?? []).map((r) => r.employee_id as string),
    ]);
    result.push({
      templateId: template.id,
      to: senders.filter((id) => !done.has(id)),
      title: template.name,
      link: chat.data ? `/messages/${chat.data.id}` : "/messages",
    });
  }
  return result;
}

/**
 * Auto-approve (owner, 2026-12-16: "if they forgot to approve, then it should be
 * directly submitted"): once a template's auto-approve time passes each day, every day
 * up to today that has stats sent but no approval yet is approved — recorded in the
 * review log as "auto". A day the HOD reopened on purpose is left for the HOD.
 * Returns how many days were approved.
 */
export async function statsAutoApprove(db: Db, date: string, time: string): Promise<number> {
  const due = (await liveTemplates(db)).filter(
    (t) => t.autoApproveTime !== null && time >= t.autoApproveTime,
  );
  if (due.length === 0) return 0;
  // Recorded as approved by the company's system account (or, failing that, whoever
  // last saved the template).
  const { data: system } = await db
    .from("employees")
    .select("id")
    .eq("access_level", "SYSTEM")
    .limit(1)
    .maybeSingle<{ id: string }>();

  let approved = 0;
  for (const template of due) {
    const approver = system?.id ?? template.updatedBy;
    if (!approver) continue;
    const [sentRows, approvalRows] = await Promise.all([
      fetchAll<{ reporting_date: string }>((a, b) =>
        db
          .from("stats_submissions")
          .select("reporting_date")
          .eq("template_id", template.id)
          .gte("reporting_date", STATS_APPROVAL_FROM)
          .lte("reporting_date", date)
          .order("reporting_date")
          .range(a, b),
      ),
      fetchAll<{ reporting_date: string }>((a, b) =>
        db
          .from("stats_day_approvals")
          .select("reporting_date")
          .eq("template_id", template.id)
          .order("reporting_date")
          .range(a, b),
      ),
    ]);
    // Any approval row (approved, or reopened by the HOD) means the HOD has it in hand.
    const handled = new Set(approvalRows.map((r) => r.reporting_date));
    const pending = [...new Set(sentRows.map((r) => r.reporting_date))].filter(
      (d) => !handled.has(d),
    );
    for (const day of pending) {
      const { error } = await db.from("stats_day_approvals").insert({
        template_id: template.id,
        reporting_date: day,
        approved_by: approver,
      });
      // Someone approved it at the same moment: nothing more to do.
      if (error) continue;
      await logReview(db, {
        team_id: template.teamId,
        template_id: template.id,
        reporting_date: day,
        action: "approved",
        detail: "auto",
        actor_id: approver,
      });
      approved += 1;
    }
  }
  return approved;
}
