import "server-only";
import { z } from "zod";
import { istDate, startOfWeek } from "@/lib/dates";
import type { CurrentEmployee } from "@/lib/session";
import {
  aggregateMyStats,
  canManageStatsTemplate,
  canSeeTeamStats,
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
  type StatsTemplate,
  type StatsTemplateVersionSummary,
} from "@/lib/stats";
import { createServiceClient } from "@/lib/supabase/admin";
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
  "version, name, fields, campaigns, frequency, deadline_time, validation_rules, calculated_fields, created_by, created_at";
type VersionRow = {
  version: number;
  name: string;
  fields: unknown;
  campaigns: unknown;
  frequency: string;
  deadline_time: string | null;
  validation_rules: unknown;
  calculated_fields: unknown;
  created_by: string | null;
  created_at: string;
};

function toTemplate(template: TemplateRow, v: VersionRow): StatsTemplate | null {
  const parsed = statsTemplateSetupSchema.safeParse({
    name: v.name,
    fields: v.fields,
    campaigns: v.campaigns,
    frequency: v.frequency,
    deadlineTime: v.deadline_time,
    validationRules: v.validation_rules,
    calculatedFields: v.calculated_fields,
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
 * "Daily Calls" and "Events"), oldest first, each at its current version — only the
 * active ones unless `includeArchived`. Empty when the HOD hasn't set one up yet, or
 * this person may not see the team's (RLS).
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
  return withCurrentVersions(supabase, (data ?? []) as TemplateRow[]);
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

export type MyStatsRange = "today" | "week" | "month" | "custom";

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
): { from: string; to: string } {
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
  const templates = await withCurrentVersions(supabase, (templateRows ?? []) as TemplateRow[]);
  if (templates.length === 0) return [];

  const today = istDate();
  // "custom" is a Team Stats-only range (owner, 2026-12-11) — "My Stats" never sends
  // it, but this keeps the shared MyStatsRange type without a runtime crash if it did.
  const from = rangeFrom(range === "custom" ? "today" : range, today);

  const results: MyStatsTeam[] = [];
  for (const template of templates) {
    const homeFields = template.fields.filter((f) => f.showOnHome);

    const { data: subs } = await supabase
      .from("stats_submissions")
      .select("reporting_date, campaign, values")
      .eq("employee_id", actor.id)
      .eq("template_id", template.id)
      .gte("reporting_date", from)
      .lte("reporting_date", today);
    const rows = (subs ?? []) as SubmissionValuesRow[];

    results.push({
      teamId: template.teamId,
      templateId: template.id,
      templateName: template.name,
      fields: homeFields,
      submittedToday: rows.some((r) => r.reporting_date === today),
      campaigns: aggregateMyStats(
        homeFields,
        rows.map((r) => ({
          reportingDate: r.reporting_date,
          campaign: r.campaign,
          values: r.values,
        })),
      ),
    });
  }
  return results;
}

export type TeamStatsEmployee = {
  employeeId: string;
  submittedToday: boolean;
  campaigns: MyStatsCampaignSummary[];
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
};

/**
 * The HOD's (or company-wide viewer's) own Home "Team Stats": the whole team's numbers
 * and an employee-wise breakdown, for everyone `canSeeTeamStats` already allows — never
 * a plain team member, who only ever sees their own rows (`loadMyStats`). `rosterIds`
 * is the team's active, non-hidden members (the caller already has this from the
 * directory it loaded for Home) — every one of them gets a row, so a team member who
 * hasn't submitted at all still shows up, not just the ones who have.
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
  const homeFields = template.fields.filter((f) => f.showOnHome);

  const today = istDate();
  const { from, to } = resolveStatsRange(rangeInput, today);
  const { data: subs } = await supabase
    .from("stats_submissions")
    .select("employee_id, reporting_date, campaign, values")
    .eq("team_id", teamId)
    .eq("template_id", template.id)
    .gte("reporting_date", from)
    .lte("reporting_date", to);
  const allRows = (subs ?? []) as (SubmissionValuesRow & { employee_id: string })[];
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

  return {
    teamId,
    templateId: template.id,
    templates: templates.map((t) => ({ id: t.id, name: t.name, archived: t.archived })),
    fields: homeFields,
    campaigns: [...new Set(allRows.map((r) => r.campaign))].sort(),
    consolidated: aggregateMyStats(homeFields, asRange(rows)),
    employees: roster.map((id) => {
      const empRows = byEmployee.get(id) ?? [];
      return {
        employeeId: id,
        submittedToday: empRows.some((r) => r.reporting_date === today),
        campaigns: aggregateMyStats(homeFields, asRange(empRows)),
      };
    }),
  };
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
  if (input.fields.filter((f) => f.showOnChatSummary).length > 3) {
    return { ok: false, error: "setupInvalid" };
  }
  const knownKey = (k: string) => keys.includes(k);
  const rulesOk = input.validationRules.every((r) =>
    r.kind === "max"
      ? knownKey(r.field) && knownKey(r.mustNotExceed)
      : r.fields.every(knownKey) && knownKey(r.total),
  );
  if (!rulesOk) return { ok: false, error: "setupInvalid" };
  if (!input.calculatedFields.every((c) => knownKey(c.numerator) && knownKey(c.denominator))) {
    return { ok: false, error: "setupInvalid" };
  }

  const db = createServiceClient(actor.id);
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
    frequency: input.frequency,
    deadline_time: input.deadlineTime,
    validation_rules: input.validationRules,
    calculated_fields: input.calculatedFields,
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
  // A team's own chat always submits for that team; any other group (a custom group,
  // "All HODs") isn't tied to one, so the submitter said which team in the form.
  const teamId = conversation.team_id ?? input.teamId;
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
    .select("version, name, fields, campaigns, validation_rules, calculated_fields")
    .eq("template_id", templateRow.id)
    .eq("version", templateRow.current_version)
    .maybeSingle<{
      version: number;
      name: string;
      fields: unknown;
      campaigns: unknown;
      validation_rules: unknown;
      calculated_fields: unknown;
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
