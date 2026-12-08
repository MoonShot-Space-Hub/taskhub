import "server-only";
import { z } from "zod";
import { canEditTraining } from "@/lib/trainings";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { loadToolsTeamId } from "./tool-queries";

/**
 * Saved people-groups (owner, 2026-12-08: "im not able to create group yet... for
 * traning" — confirmed: save a named set of people once, pick the whole group again
 * on this or future trainings). A selection-time convenience only — picking a group
 * in the training editor just merges its members into that training's own
 * `training_people` rows; nothing here is itself read as part of a training's
 * audience. Managed by the same people who manage trainings (AI & Automation team +
 * Super Admin, `canEditTraining`).
 */

export type PeopleGroup = { id: string; name: string; memberIds: string[] };
export type PeopleGroupError =
  "notAllowed" | "notFound" | "nameRequired" | "nameTaken" | "pickSomeone" | "generic";
export type PeopleGroupResult = { ok: true; id?: string } | { ok: false; error: PeopleGroupError };

const uuid = z.uuid();
const nameInput = z.string().trim().min(1, "nameRequired").max(100);

async function checkEditor(me: CurrentEmployee): Promise<boolean> {
  return canEditTraining(me, await loadToolsTeamId());
}

function cleanMemberIds(memberIds: string[]): string[] {
  return [...new Set(memberIds.filter((id) => uuid.safeParse(id).success))];
}

/** Every saved group this person may manage, with its live members. Empty for
 * anyone who isn't an editor — these are never shown to anyone else. */
export async function loadPeopleGroups(me: CurrentEmployee): Promise<PeopleGroup[]> {
  if (!(await checkEditor(me))) return [];
  const db = createServiceClient(me.id);
  const [groups, members] = await Promise.all([
    db.from("people_groups").select("id, name").is("removed_at", null).order("name"),
    db.from("people_group_members").select("group_id, employee_id").is("removed_at", null),
  ]);
  if (groups.error || !groups.data) return [];
  const memberRows = (members.data ?? []) as { group_id: string; employee_id: string }[];
  return (groups.data as { id: string; name: string }[]).map((g) => ({
    id: g.id,
    name: g.name,
    memberIds: memberRows.filter((m) => m.group_id === g.id).map((m) => m.employee_id),
  }));
}

export async function createPeopleGroup(
  me: CurrentEmployee,
  name: string,
  memberIds: string[],
): Promise<PeopleGroupResult> {
  if (!(await checkEditor(me))) return { ok: false, error: "notAllowed" };
  const parsedName = nameInput.safeParse(name);
  if (!parsedName.success) return { ok: false, error: "nameRequired" };
  const ids = cleanMemberIds(memberIds);
  if (!ids.length) return { ok: false, error: "pickSomeone" };
  const db = createServiceClient(me.id);
  const { data, error } = await db
    .from("people_groups")
    .insert({ name: parsedName.data, created_by: me.id })
    .select("id")
    .single<{ id: string }>();
  if (error?.code === "23505") return { ok: false, error: "nameTaken" };
  if (error || !data) {
    console.error("Could not create people group:", error?.message);
    return { ok: false, error: "generic" };
  }
  const { error: memberError } = await db
    .from("people_group_members")
    .insert(ids.map((employee_id) => ({ group_id: data.id, employee_id, added_by: me.id })));
  if (memberError) {
    console.error("Could not add people-group members:", memberError.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, id: data.id };
}

export async function renamePeopleGroup(
  me: CurrentEmployee,
  groupId: string,
  name: string,
): Promise<PeopleGroupResult> {
  if (!(await checkEditor(me))) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(groupId).success) return { ok: false, error: "notFound" };
  const parsedName = nameInput.safeParse(name);
  if (!parsedName.success) return { ok: false, error: "nameRequired" };
  const db = createServiceClient(me.id);
  const { data, error } = await db
    .from("people_groups")
    .update({ name: parsedName.data })
    .eq("id", groupId)
    .is("removed_at", null)
    .select("id");
  if (error?.code === "23505") return { ok: false, error: "nameTaken" };
  if (error) {
    console.error("Could not rename people group:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Diff-against-live-rows save, same pattern as syncTrainingPeople. */
export async function setPeopleGroupMembers(
  me: CurrentEmployee,
  groupId: string,
  memberIds: string[],
): Promise<PeopleGroupResult> {
  if (!(await checkEditor(me))) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(groupId).success) return { ok: false, error: "notFound" };
  const ids = cleanMemberIds(memberIds);
  if (!ids.length) return { ok: false, error: "pickSomeone" };
  const db = createServiceClient(me.id);
  const { data: current, error: readError } = await db
    .from("people_group_members")
    .select("employee_id")
    .eq("group_id", groupId)
    .is("removed_at", null);
  if (readError) return { ok: false, error: "generic" };
  const currentIds = (current as { employee_id: string }[] | null)?.map((r) => r.employee_id) ?? [];
  const toAdd = ids.filter((id) => !currentIds.includes(id));
  const toRemove = currentIds.filter((id) => !ids.includes(id));
  if (toAdd.length) {
    const { error } = await db
      .from("people_group_members")
      .insert(toAdd.map((employee_id) => ({ group_id: groupId, employee_id, added_by: me.id })));
    if (error) return { ok: false, error: "generic" };
  }
  if (toRemove.length) {
    const { error } = await db
      .from("people_group_members")
      .update({ removed_at: new Date().toISOString(), removed_by: me.id })
      .eq("group_id", groupId)
      .in("employee_id", toRemove)
      .is("removed_at", null);
    if (error) return { ok: false, error: "generic" };
  }
  return { ok: true };
}

/** Hides a group from pickers. Nothing is deleted: past trainings that already
 * used it keep their own `training_people` rows untouched. */
export async function archivePeopleGroup(
  me: CurrentEmployee,
  groupId: string,
): Promise<PeopleGroupResult> {
  if (!(await checkEditor(me))) return { ok: false, error: "notAllowed" };
  if (!uuid.safeParse(groupId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(me.id);
  const { data, error } = await db
    .from("people_groups")
    .update({ removed_at: new Date().toISOString(), removed_by: me.id })
    .eq("id", groupId)
    .is("removed_at", null)
    .select("id");
  if (error) {
    console.error("Could not archive people group:", error.message);
    return { ok: false, error: "generic" };
  }
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}
