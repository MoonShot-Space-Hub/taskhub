import "server-only";
import { z } from "zod";
import {
  TARGET_KINDS,
  canManageAutomation,
  canReceiveRule,
  rulesFor,
  type AutomationEvent,
  type Rule,
} from "@/lib/automations";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { TASK_STATUSES } from "@/lib/tasks/model";
import { notify } from "./notify";
import { loadPeopleFacts } from "./people-facts";

/**
 * Automations (Version 2.0). runAutomations() is called after a task's status or a
 * tracker item's column changes, and tells the people each matching rule names. It never
 * throws: a rule that fails must not undo the change that set it off. Every firing is
 * logged in automation_runs.
 */

type Db = ReturnType<typeof createServiceClient>;

/** Task status in words, for the alert text (the app is English only). */
export const STATUS_WORDS: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  blocked: "Blocked",
  on_hold: "On hold",
  done: "Done",
  cancelled: "Cancelled",
};

const RULE_COLUMNS =
  "id, name, team_id, trigger_kind, tracker_id, status, target_kind, target_person, enabled";

type RuleRow = {
  id: string;
  name: string;
  team_id: string | null;
  trigger_kind: Rule["triggerKind"];
  tracker_id: string | null;
  status: string;
  target_kind: Rule["targetKind"];
  target_person: string | null;
  enabled: boolean;
};

const toRule = (r: RuleRow): Rule => ({
  id: r.id,
  name: r.name,
  teamId: r.team_id,
  triggerKind: r.trigger_kind,
  trackerId: r.tracker_id,
  status: r.status,
  targetKind: r.target_kind,
  targetPerson: r.target_person,
  enabled: r.enabled,
});

export type Subject = {
  id: string;
  title: string;
  ownerId: string | null;
  createdById: string | null;
  link: string;
  /** The status or column name in words ("Blocked", "Payment pending"). */
  statusLabel: string;
};

async function targetsOf(db: Db, rule: Rule, event: AutomationEvent, subject: Subject) {
  switch (rule.targetKind) {
    case "person":
      return rule.targetPerson ? [rule.targetPerson] : [];
    case "owner":
      return subject.ownerId ? [subject.ownerId] : [];
    case "giver":
      return subject.createdById ? [subject.createdById] : [];
    case "team_hods": {
      const { data } = await db
        .from("team_leads")
        .select("employee_id")
        .eq("team_id", event.teamId)
        .is("removed_at", null);
      return (data ?? []).map((r) => r.employee_id as string);
    }
    case "managers": {
      const { data } = await db
        .from("employees")
        .select("id")
        .eq("access_level", "MANAGER")
        .eq("active", true);
      return (data ?? []).map((r) => r.id as string);
    }
  }
}

export async function runAutomations(
  db: Db,
  actor: { id: string; name: string },
  event: AutomationEvent,
  subject: Subject,
) {
  try {
    const { data } = await db
      .from("automations")
      .select(RULE_COLUMNS)
      .eq("trigger_kind", event.kind)
      .eq("status", event.status)
      .eq("enabled", true)
      .is("archived_at", null);
    const rules = rulesFor(((data ?? []) as RuleRow[]).map(toRule), event);
    for (const rule of rules) {
      const to = [...new Set(await targetsOf(db, rule, event, subject))];
      await notify(
        db,
        actor.id,
        to.map((id) => ({
          to: id,
          kind: "automation" as const,
          link: subject.link,
          params: {
            from: actor.name,
            task: subject.title,
            rule: rule.name,
            note: subject.statusLabel,
          },
        })),
      );
      const { error } = await db
        .from("automation_runs")
        .insert({ automation_id: rule.id, subject_id: subject.id, notified: to.length });
      if (error) console.error("Could not log automation run:", error.message);
    }
  } catch (error) {
    console.error("Automation failed:", error);
  }
}

// ---------------------------------------------------------------------------
// Rules: read, add, switch on/off, archive
// ---------------------------------------------------------------------------

export type AutomationSummary = Rule & { runs30: number; archived: boolean };

/** Rules this person may see, with how often each fired in the last 30 days. */
export async function loadAutomations(): Promise<AutomationSummary[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("automations")
    .select(`${RULE_COLUMNS}, archived_at`)
    .order("created_at");
  if (error) {
    console.error("Could not load automations:", error.message);
    return [];
  }
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const rows = data as (RuleRow & { archived_at: string | null })[];
  // Counted in the database per rule (a plain list would stop at 1,000 rows).
  const counts = await Promise.all(
    rows.map(async (r) => {
      const { count } = await supabase
        .from("automation_runs")
        .select("id", { count: "exact", head: true })
        .eq("automation_id", r.id)
        .gte("created_at", since);
      return count ?? 0;
    }),
  );
  return rows.map((r, i) => ({
    ...toRule(r),
    runs30: counts[i] ?? 0,
    archived: r.archived_at !== null,
  }));
}

export type AutomationResult =
  | { ok: true; id?: string }
  | { ok: false; error: "notAllowed" | "notFound" | "invalid" | "generic" };

export const automationInput = z.object({
  name: z.string().trim().min(1).max(100),
  teamId: z.uuid().nullable(),
  triggerKind: z.enum(["task_status", "tracker_stage"]),
  trackerId: z.uuid().nullable(),
  status: z.string().min(1).max(40),
  targetKind: z.enum(TARGET_KINDS),
  targetPerson: z.uuid().nullable(),
});

export async function saveAutomation(
  actor: CurrentEmployee,
  raw: z.input<typeof automationInput>,
): Promise<AutomationResult> {
  const parsed = automationInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const input = parsed.data;
  const db = createServiceClient(actor.id);

  let teamId = input.teamId;
  if (input.triggerKind === "tracker_stage") {
    // A tracker rule belongs to the tracker's team, and the column must exist.
    if (!input.trackerId) return { ok: false, error: "invalid" };
    const { data: tracker } = await db
      .from("trackers")
      .select("team_id, stages")
      .eq("id", input.trackerId)
      .maybeSingle<{ team_id: string; stages: { key: string }[] }>();
    if (!tracker) return { ok: false, error: "notFound" };
    if (!tracker.stages.some((s) => s.key === input.status)) return { ok: false, error: "invalid" };
    teamId = tracker.team_id;
  } else if (!(TASK_STATUSES as readonly string[]).includes(input.status)) {
    return { ok: false, error: "invalid" };
  }
  if (!canManageAutomation(actor, teamId)) return { ok: false, error: "notAllowed" };
  if (input.targetKind === "person") {
    if (!input.targetPerson) return { ok: false, error: "invalid" };
    // The person told must be able to see this team's work.
    const target = (await loadPeopleFacts(db, [input.targetPerson])).get(input.targetPerson);
    if (!target || !canReceiveRule(target, teamId)) return { ok: false, error: "notAllowed" };
  }

  const { data, error } = await db
    .from("automations")
    .insert({
      name: input.name,
      team_id: teamId,
      trigger_kind: input.triggerKind,
      tracker_id: input.triggerKind === "tracker_stage" ? input.trackerId : null,
      status: input.status,
      target_kind: input.targetKind,
      target_person: input.targetKind === "person" ? input.targetPerson : null,
      created_by: actor.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) {
    console.error("Could not save automation:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: data.id };
}

/** Switch a rule on/off, or archive it (kept, never deleted). */
export async function changeAutomation(
  actor: CurrentEmployee,
  id: string,
  change: { enabled?: boolean; archived?: boolean },
): Promise<AutomationResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: rule } = await db
    .from("automations")
    .select("team_id")
    .eq("id", id)
    .maybeSingle<{ team_id: string | null }>();
  if (!rule) return { ok: false, error: "notFound" };
  if (!canManageAutomation(actor, rule.team_id)) return { ok: false, error: "notAllowed" };
  const update: Record<string, unknown> = {};
  if (change.enabled !== undefined) update.enabled = change.enabled;
  if (change.archived !== undefined) {
    update.archived_at = change.archived ? new Date().toISOString() : null;
  }
  const { error } = await db.from("automations").update(update).eq("id", id);
  return error ? { ok: false, error: "generic" } : { ok: true };
}
