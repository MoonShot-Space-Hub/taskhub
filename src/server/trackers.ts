import "server-only";
import { z } from "zod";
import { canAssignTo } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import {
  canSetUpTracker,
  canUseTracker,
  cleanValues,
  fieldsSchema,
  isOpenStage,
  stagesSchema,
  type Tracker,
  type TrackerItem,
} from "@/lib/trackers";
import { runAutomations } from "./automations";
import { notify } from "./notify";
import { loadPeopleFacts } from "./people-facts";

/**
 * Team trackers (Version 1.7). Reads go through the person's session (RLS); writes go
 * through here: zod → canUseTracker / canSetUpTracker → service-role client naming the
 * actor (the database writes the item history). Nothing is deleted: items are archived.
 */

export type TrackerError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "stageInvalid"
  | "personInvalid"
  | "valueInvalid"
  | "setupInvalid"
  | "generic";
export type TrackerResult =
  { ok: true; id?: string } | { ok: false; error: TrackerError; field?: string };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type TrackerRow = {
  id: string;
  slug: string;
  team_id: string;
  name: string;
  item_label: string;
  stages: unknown;
  fields: unknown;
};

function toTracker(r: TrackerRow): Tracker | null {
  const stages = stagesSchema.safeParse(r.stages);
  const fields = fieldsSchema.safeParse(r.fields);
  if (!stages.success || !fields.success) return null;
  return {
    id: r.id,
    slug: r.slug,
    teamId: r.team_id,
    name: r.name,
    itemLabel: r.item_label,
    stages: stages.data,
    fields: fields.data,
  };
}

const TRACKER_COLUMNS = "id, slug, team_id, name, item_label, stages, fields";
const ITEM_COLUMNS = "id, number, title, stage, owner_id, due_date, values, created_at, updated_at";

type ItemRow = {
  id: string;
  number: number;
  title: string;
  stage: string;
  owner_id: string | null;
  due_date: string | null;
  values: Record<string, string | number>;
  created_at: string;
  updated_at: string;
};

const toItem = (r: ItemRow): TrackerItem => ({
  id: r.id,
  number: r.number,
  title: r.title,
  stage: r.stage,
  ownerId: r.owner_id,
  dueDate: r.due_date,
  values: r.values ?? {},
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/** Trackers this person may use, with how many items are still open in each. */
export async function loadMyTrackers(
  meId: string,
): Promise<(Tracker & { open: number; mine: number })[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("trackers")
    .select(TRACKER_COLUMNS)
    .is("archived_at", null)
    .order("position")
    .order("name");
  if (error) {
    console.error("Could not load trackers:", error.message);
    return [];
  }
  const trackers = (data as TrackerRow[]).map(toTracker).filter((t): t is Tracker => Boolean(t));
  if (trackers.length === 0) return [];
  const rows = (await fetchAll((from, to) =>
    supabase
      .from("tracker_items")
      .select("tracker_id, stage, owner_id")
      .is("archived_at", null)
      .order("id")
      .range(from, to),
  ).catch(() => [])) as { tracker_id: string; stage: string; owner_id: string | null }[];
  return trackers.map((t) => {
    const open = rows.filter((r) => r.tracker_id === t.id && isOpenStage(t, r.stage));
    return { ...t, open: open.length, mine: open.filter((r) => r.owner_id === meId).length };
  });
}

/** One tracker and its items (not archived), or null when it can't be seen. */
export async function loadTracker(
  slug: string,
): Promise<{ tracker: Tracker; items: TrackerItem[] } | null> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("trackers")
    .select(TRACKER_COLUMNS)
    .eq("slug", slug)
    .is("archived_at", null)
    .maybeSingle<TrackerRow>();
  const tracker = data ? toTracker(data) : null;
  if (!tracker) return null;
  const rows = await fetchAll((from, to) =>
    supabase
      .from("tracker_items")
      .select(ITEM_COLUMNS)
      .eq("tracker_id", tracker.id)
      .is("archived_at", null)
      .order("number", { ascending: false })
      .range(from, to),
  );
  return { tracker, items: (rows as ItemRow[]).map(toItem) };
}

export type ItemHistory = {
  id: number;
  actorId: string | null;
  actorLabel: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}[];

export async function loadItemHistory(itemId: string): Promise<ItemHistory> {
  if (!uuid.safeParse(itemId).success) return [];
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("tracker_item_history")
    .select("id, actor_id, actor_label, field, old_value, new_value, created_at")
    .eq("item_id", itemId)
    .order("id", { ascending: false })
    .limit(100);
  return (data ?? []).map((h) => ({
    id: h.id as number,
    actorId: h.actor_id as string | null,
    actorLabel: h.actor_label as string,
    field: h.field as string,
    oldValue: h.old_value as string | null,
    newValue: h.new_value as string | null,
    createdAt: h.created_at as string,
  }));
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

async function trackerById(db: Db, id: string): Promise<Tracker | null> {
  const { data } = await db
    .from("trackers")
    .select(TRACKER_COLUMNS)
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle<TrackerRow>();
  return data ? toTracker(data) : null;
}

async function itemFacts(db: Db, id: string) {
  const { data } = await db
    .from("tracker_items")
    .select("id, tracker_id, owner_id, created_by, title, stage, archived_at")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      tracker_id: string;
      owner_id: string | null;
      created_by: string;
      title: string;
      stage: string;
      archived_at: string | null;
    }>();
  return data;
}

/** The person doing it must use this tracker, and the actor must be allowed to give them work. */
async function ownerOk(db: Db, actor: CurrentEmployee, ownerId: string, teamId: string) {
  if (ownerId === actor.id) return true;
  const person = (await loadPeopleFacts(db, [ownerId])).get(ownerId);
  if (!person || !canUseTracker(person, teamId)) return false;
  // Team members may hand work to each other inside their own tracker.
  return canAssignTo(actor, person) || person.teamIds.includes(teamId);
}

export const itemInput = z.object({
  id: uuid.nullable().default(null),
  trackerId: uuid,
  title: z.string().trim().min(1, "titleRequired").max(200),
  stage: z.string().max(40),
  ownerId: uuid.nullable().default(null),
  dueDate: isoDate.nullable().default(null),
  values: z.record(z.string(), z.unknown()).default({}),
});

export async function saveItem(
  actor: CurrentEmployee,
  raw: z.input<typeof itemInput>,
): Promise<TrackerResult> {
  const parsed = itemInput.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message === "titleRequired" ? "titleRequired" : "generic",
    };
  }
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  const tracker = await trackerById(db, input.trackerId);
  if (!tracker) return { ok: false, error: "notFound" };
  if (!canUseTracker(actor, tracker.teamId)) return { ok: false, error: "notAllowed" };
  if (!tracker.stages.some((s) => s.key === input.stage))
    return { ok: false, error: "stageInvalid" };
  const values = cleanValues(tracker.fields, input.values);
  if (!values.ok) return { ok: false, error: "valueInvalid", field: values.field };

  const before = input.id ? await itemFacts(db, input.id) : null;
  if (input.id && (!before || before.tracker_id !== tracker.id || before.archived_at)) {
    return { ok: false, error: "notFound" };
  }
  if (input.ownerId && input.ownerId !== before?.owner_id) {
    if (!(await ownerOk(db, actor, input.ownerId, tracker.teamId))) {
      return { ok: false, error: "personInvalid" };
    }
  }

  const row = {
    title: input.title,
    stage: input.stage,
    owner_id: input.ownerId,
    due_date: input.dueDate,
    values: values.values,
  };
  const { data, error } = input.id
    ? await db
        .from("tracker_items")
        .update(row)
        .eq("id", input.id)
        .select("id")
        .single<{ id: string }>()
    : await db
        .from("tracker_items")
        .insert({ ...row, tracker_id: tracker.id, created_by: actor.id })
        .select("id")
        .single<{ id: string }>();
  if (error || !data) {
    console.error("Could not save tracker item:", error?.message);
    return { ok: false, error: "generic" };
  }

  if (!before || before.stage !== input.stage) {
    await stageRules(db, actor, tracker, {
      id: data.id,
      title: input.title,
      ownerId: input.ownerId,
      createdById: before?.created_by ?? actor.id,
      stage: input.stage,
    });
  }
  if (input.ownerId && input.ownerId !== actor.id && input.ownerId !== before?.owner_id) {
    await notify(db, actor.id, [
      {
        to: input.ownerId,
        kind: "tracker_assigned",
        link: `/trackers/${tracker.slug}?item=${data.id}`,
        params: { from: actor.name, task: input.title, team: tracker.name },
      },
    ]);
  }
  return { ok: true, id: data.id };
}

/** Move an item to another column (one tap or drag on the board). */
export async function moveItem(
  actor: CurrentEmployee,
  itemId: string,
  stage: string,
): Promise<TrackerResult> {
  if (!uuid.safeParse(itemId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const item = await itemFacts(db, itemId);
  if (!item || item.archived_at) return { ok: false, error: "notFound" };
  const tracker = await trackerById(db, item.tracker_id);
  if (!tracker) return { ok: false, error: "notFound" };
  if (!canUseTracker(actor, tracker.teamId)) return { ok: false, error: "notAllowed" };
  if (!tracker.stages.some((s) => s.key === stage)) return { ok: false, error: "stageInvalid" };
  const { error } = await db.from("tracker_items").update({ stage }).eq("id", itemId);
  if (error) {
    console.error("Could not move tracker item:", error.message);
    return { ok: false, error: "generic" };
  }
  if (stage !== item.stage) {
    await stageRules(db, actor, tracker, {
      id: itemId,
      title: item.title,
      ownerId: item.owner_id,
      createdById: item.created_by,
      stage,
    });
  }
  return { ok: true };
}

/** Rules like "when a lead moves to Payment pending, tell the HOD" (Automations). */
async function stageRules(
  db: Db,
  actor: CurrentEmployee,
  tracker: Tracker,
  item: { id: string; title: string; ownerId: string | null; createdById: string; stage: string },
) {
  await runAutomations(
    db,
    actor,
    { kind: "tracker_stage", trackerId: tracker.id, teamId: tracker.teamId, status: item.stage },
    {
      id: item.id,
      title: item.title,
      ownerId: item.ownerId,
      createdById: item.createdById,
      link: `/trackers/${tracker.slug}?item=${item.id}`,
      statusLabel: tracker.stages.find((s) => s.key === item.stage)?.label ?? item.stage,
    },
  );
}

/** Archive (hide) an item, or bring it back. Kept in the database and its history. */
export async function setItemArchived(
  actor: CurrentEmployee,
  itemId: string,
  archived: boolean,
): Promise<TrackerResult> {
  if (!uuid.safeParse(itemId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const item = await itemFacts(db, itemId);
  if (!item) return { ok: false, error: "notFound" };
  const tracker = await trackerById(db, item.tracker_id);
  if (!tracker) return { ok: false, error: "notFound" };
  if (!canUseTracker(actor, tracker.teamId)) return { ok: false, error: "notAllowed" };
  // Brought back after its column was removed: it goes to the first column, so it shows.
  const firstStage = tracker.stages[0]?.key;
  const stageGone = !tracker.stages.some((s) => s.key === item.stage);
  const { error } = await db
    .from("tracker_items")
    .update({
      archived_at: archived ? new Date().toISOString() : null,
      ...(!archived && stageGone && firstStage ? { stage: firstStage } : {}),
    })
    .eq("id", itemId);
  return error ? { ok: false, error: "generic" } : { ok: true };
}

/**
 * Change a tracker's columns and boxes (HOD, Manager, Admins). A column that still has
 * items cannot be removed, so no work disappears from the board.
 */
export async function saveTrackerSetup(
  actor: CurrentEmployee,
  trackerId: string,
  raw: { name: string; stages: unknown; fields: unknown },
): Promise<TrackerResult> {
  if (!uuid.safeParse(trackerId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const tracker = await trackerById(db, trackerId);
  if (!tracker) return { ok: false, error: "notFound" };
  if (!canSetUpTracker(actor, tracker.teamId)) return { ok: false, error: "notAllowed" };
  const name = z.string().trim().min(1).max(60).safeParse(raw.name);
  const stages = stagesSchema.safeParse(raw.stages);
  const fields = fieldsSchema.safeParse(raw.fields);
  if (!name.success || !stages.success || !fields.success) {
    return { ok: false, error: "setupInvalid" };
  }
  const keys = [...stages.data.map((s) => s.key), ...fields.data.map((f) => `f:${f.key}`)];
  if (new Set(keys).size !== keys.length) return { ok: false, error: "setupInvalid" };
  if (fields.data.some((f) => f.type === "choice" && !(f.options ?? []).length)) {
    return { ok: false, error: "setupInvalid" };
  }

  const removed = tracker.stages.filter((s) => !stages.data.some((n) => n.key === s.key));
  if (removed.length) {
    const { count } = await db
      .from("tracker_items")
      .select("id", { count: "exact", head: true })
      .eq("tracker_id", trackerId)
      .is("archived_at", null)
      .in(
        "stage",
        removed.map((s) => s.key),
      );
    if ((count ?? 0) > 0) return { ok: false, error: "stageInvalid" };
  }

  const { error } = await db
    .from("trackers")
    .update({ name: name.data, stages: stages.data, fields: fields.data })
    .eq("id", trackerId);
  if (error) {
    console.error("Could not save tracker setup:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}
