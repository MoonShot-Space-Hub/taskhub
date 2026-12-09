import "server-only";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import {
  canManageStatsTemplate,
  statsTemplateSetupSchema,
  type StatsTemplate,
  type StatsTemplateVersionSummary,
} from "@/lib/stats";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * MV Stats reporting templates (Part 1). Reads go through the person's session (RLS);
 * writes go through here: zod → canManageStatsTemplate → service-role client. Nothing
 * is overwritten: every save is a new, append-only template_version row.
 */

export type StatsError = "notAllowed" | "notFound" | "setupInvalid" | "generic";
export type StatsResult = { ok: true } | { ok: false; error: StatsError; field?: string };

const uuid = z.uuid();

type TemplateRow = { id: string; team_id: string; current_version: number };
type VersionRow = {
  version: number;
  fields: unknown;
  campaigns: unknown;
  frequency: string;
  deadline_time: string | null;
  created_by: string | null;
  created_at: string;
};

function toTemplate(template: TemplateRow, v: VersionRow): StatsTemplate | null {
  const parsed = statsTemplateSetupSchema.safeParse({
    fields: v.fields,
    campaigns: v.campaigns,
    frequency: v.frequency,
    deadlineTime: v.deadline_time,
  });
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    id: template.id,
    teamId: template.team_id,
    version: v.version,
    updatedAt: v.created_at,
    updatedBy: v.created_by,
  };
}

/** A team's current reporting template, or `null` when its HOD hasn't set one up yet,
 * or this person may not see it. */
export async function loadStatsTemplate(teamId: string): Promise<StatsTemplate | null> {
  if (!uuid.safeParse(teamId).success) return null;
  const supabase = await createSessionClient();
  const { data: template } = await supabase
    .from("stats_templates")
    .select("id, team_id, current_version")
    .eq("team_id", teamId)
    .maybeSingle<TemplateRow>();
  if (!template) return null;
  const { data: version } = await supabase
    .from("stats_template_versions")
    .select("version, fields, campaigns, frequency, deadline_time, created_by, created_at")
    .eq("template_id", template.id)
    .eq("version", template.current_version)
    .maybeSingle<VersionRow>();
  return version ? toTemplate(template, version) : null;
}

/** Every past version of a team's template, newest first (who changed what, and when). */
export async function loadStatsTemplateHistory(
  teamId: string,
): Promise<StatsTemplateVersionSummary[]> {
  if (!uuid.safeParse(teamId).success) return [];
  const supabase = await createSessionClient();
  const { data: template } = await supabase
    .from("stats_templates")
    .select("id")
    .eq("team_id", teamId)
    .maybeSingle<{ id: string }>();
  if (!template) return [];
  const { data } = await supabase
    .from("stats_template_versions")
    .select("version, created_by, created_at")
    .eq("template_id", template.id)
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

/**
 * Saves a team's reporting fields, campaigns, frequency and deadline as a brand-new
 * template version (the HOD, the Manager, or an Admin). The team's first save also
 * creates its `stats_templates` row, seeded from `DEFAULT_STATS_FIELDS` only as the
 * form's own starting point — this function always saves exactly what it's given.
 */
export async function saveStatsTemplate(
  actor: CurrentEmployee,
  teamId: string,
  raw: unknown,
): Promise<StatsResult> {
  if (!uuid.safeParse(teamId).success) return { ok: false, error: "notFound" };
  if (!canManageStatsTemplate(actor, teamId)) return { ok: false, error: "notAllowed" };
  const parsed = statsTemplateSetupSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "setupInvalid" };
  const input = parsed.data;
  const keys = input.fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) return { ok: false, error: "setupInvalid" };
  if (input.fields.some((f) => f.type === "choice" && !(f.options ?? []).length)) {
    return { ok: false, error: "setupInvalid" };
  }

  const db = createServiceClient(actor.id);
  const { data: existing } = await db
    .from("stats_templates")
    .select("id, current_version")
    .eq("team_id", teamId)
    .maybeSingle<{ id: string; current_version: number }>();

  const templateId =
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
  if (!templateId) return { ok: false, error: "generic" };

  const nextVersion = (existing?.current_version ?? 0) + 1;
  const { error: versionError } = await db.from("stats_template_versions").insert({
    template_id: templateId,
    version: nextVersion,
    fields: input.fields,
    campaigns: input.campaigns,
    frequency: input.frequency,
    deadline_time: input.deadlineTime,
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
      .eq("id", templateId);
    if (error) {
      console.error("Could not advance stats template version:", error.message);
      return { ok: false, error: "generic" };
    }
  }
  return { ok: true };
}
