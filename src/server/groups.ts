import "server-only";
import { z } from "zod";
import {
  canSendWhenAdminsOnly,
  canSetAdminsOnly,
  groupPowers,
  type GroupFacts,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import type { SystemEvent } from "@/lib/system-event";
import { notify } from "./notify";

/**
 * Group admin actions (WhatsApp style). Every change also leaves a small line in the
 * chat, e.g. "Priya added Sneha", stored as a system message with the facts in JSON
 * so each reader sees it in their own language.
 */

export type GroupError = "notAllowed" | "notFound" | "nameRequired" | "teamMember" | "generic";
export type GroupResult = { ok: true } | { ok: false; error: GroupError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();

/** The AI & Automation team (app setting "tools_team"), for the announcements group's powers. */
async function aiTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle<{ value: unknown }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

async function systemMessage(db: Db, conversationId: string, actorId: string, event: SystemEvent) {
  await db.from("messages").insert({
    conversation_id: conversationId,
    sender_id: actorId,
    kind: "system",
    body: JSON.stringify(event),
  });
}

/** The group, my place in it, and what I may do. */
export async function loadGroup(db: Db, actor: CurrentEmployee, conversationId: string) {
  if (!uuid.safeParse(conversationId).success) return null;
  const [{ data: conversation }, { data: me }, aiTeam] = await Promise.all([
    db
      .from("conversations")
      .select("id, kind, title, team_id, system_key")
      .eq("id", conversationId)
      .maybeSingle<{
        id: string;
        kind: GroupFacts["kind"];
        title: string;
        team_id: string | null;
        system_key: string | null;
      }>(),
    db
      .from("conversation_members")
      .select("role, left_at")
      .eq("conversation_id", conversationId)
      .eq("employee_id", actor.id)
      .maybeSingle<{ role: "admin" | "member"; left_at: string | null }>(),
    aiTeamId(db),
  ]);
  if (!conversation) return null;
  const facts: GroupFacts = {
    kind: conversation.kind,
    systemKey: conversation.system_key,
    teamId: conversation.team_id,
    myRole: me && !me.left_at ? me.role : null,
  };
  return { conversation, facts, aiTeam, powers: groupPowers(actor, facts, aiTeam) };
}

/**
 * True when this chat is "Only admins can send messages" and I am not allowed to send
 * there. Every way into a chat (typing, files, forwards, polls) asks this first.
 */
export async function adminsOnlyBlocks(
  actor: CurrentEmployee,
  conversationId: string,
): Promise<boolean> {
  if (!uuid.safeParse(conversationId).success) return false;
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("conversations")
    .select("admins_only")
    .eq("id", conversationId)
    .maybeSingle<{ admins_only: boolean }>();
  if (!data?.admins_only) return false;
  const group = await loadGroup(db, actor, conversationId);
  return !group || !canSendWhenAdminsOnly(actor, group.facts, group.aiTeam);
}

/** Turns "Only admins can send messages" on or off (WhatsApp's group setting). */
export async function setGroupAdminsOnly(
  actor: CurrentEmployee,
  conversationId: string,
  on: boolean,
): Promise<GroupResult> {
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!canSetAdminsOnly(actor, group.facts, group.aiTeam))
    return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("conversations")
    .update({ admins_only: on })
    .eq("id", conversationId);
  if (error) return fail("admins only", error.message);
  await systemMessage(db, conversationId, actor.id, { e: "adminsOnly", by: actor.id, on });
  return { ok: true };
}

async function teamMemberIds(db: Db, teamId: string) {
  const [{ data: main }, { data: extra }] = await Promise.all([
    db.from("employees").select("id").eq("main_team_id", teamId),
    db.from("employee_teams").select("employee_id").eq("team_id", teamId).is("removed_at", null),
  ]);
  return new Set([
    ...(main ?? []).map((r) => r.id as string),
    ...(extra ?? []).map((r) => r.employee_id as string),
  ]);
}

export async function addGroupMembers(
  actor: CurrentEmployee,
  conversationId: string,
  employeeIds: string[],
): Promise<GroupResult> {
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.manageMembers) return { ok: false, error: "notAllowed" };

  const ids = [...new Set(employeeIds.filter((id) => uuid.safeParse(id).success))].slice(0, 100);
  const { data: people } = ids.length
    ? await db
        .from("employees")
        .select("id")
        .in("id", ids)
        .eq("active", true)
        .eq("is_hidden", false)
    : { data: [] };
  const valid = (people ?? []).map((p) => p.id as string);
  if (valid.length === 0) return { ok: false, error: "generic" };

  const { error } = await db.from("conversation_members").upsert(
    valid.map((id) => ({
      conversation_id: conversationId,
      employee_id: id,
      left_at: null,
      is_guest: group.powers.guestsOnly,
      role: "member",
    })),
    { onConflict: "conversation_id,employee_id" },
  );
  if (error) return fail("add members", error.message);

  await systemMessage(db, conversationId, actor.id, { e: "added", by: actor.id, who: valid });
  await notify(
    db,
    actor.id,
    valid.map((to) => ({
      to,
      kind: "added_to_group" as const,
      link: `/messages/${conversationId}`,
      params: { from: actor.name, group: group.conversation.title },
    })),
  );
  return { ok: true };
}

export async function removeGroupMember(
  actor: CurrentEmployee,
  conversationId: string,
  employeeId: string,
): Promise<GroupResult> {
  if (!uuid.safeParse(employeeId).success || employeeId === actor.id)
    return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.manageMembers) return { ok: false, error: "notAllowed" };
  // The Super Admin is in every group and cannot be removed (owner, 2026-11-13).
  const { data: target } = await db
    .from("employees")
    .select("access_level")
    .eq("id", employeeId)
    .maybeSingle<{ access_level: string }>();
  if (target?.access_level === "SUPER_ADMIN") return { ok: false, error: "notAllowed" };

  if (group.powers.guestsOnly) {
    // Team members belong to the team group; change their team in People instead.
    const { data: member } = await db
      .from("conversation_members")
      .select("is_guest")
      .eq("conversation_id", conversationId)
      .eq("employee_id", employeeId)
      .maybeSingle<{ is_guest: boolean }>();
    const inTeam =
      group.conversation.team_id &&
      (await teamMemberIds(db, group.conversation.team_id)).has(employeeId);
    if (!member?.is_guest || inTeam) return { ok: false, error: "teamMember" };
  }

  const { data, error } = await db
    .from("conversation_members")
    .update({ left_at: new Date().toISOString(), role: "member", removed_by: actor.id })
    .eq("conversation_id", conversationId)
    .eq("employee_id", employeeId)
    .is("left_at", null)
    .select("employee_id");
  if (error) return fail("remove member", error.message);
  if (!data?.length) return { ok: false, error: "notFound" };
  await systemMessage(db, conversationId, actor.id, {
    e: "removed",
    by: actor.id,
    who: employeeId,
  });
  await notify(db, actor.id, [
    {
      to: employeeId,
      kind: "removed_from_group" as const,
      link: "/messages",
      params: { group: group.conversation.title },
    },
  ]);
  return { ok: true };
}

export async function setGroupAdmin(
  actor: CurrentEmployee,
  conversationId: string,
  employeeId: string,
  on: boolean,
): Promise<GroupResult> {
  if (!uuid.safeParse(employeeId).success) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.makeAdmin) return { ok: false, error: "notAllowed" };
  if (!on) {
    // The Super Admin stays admin of every group (owner, 2026-11-13).
    const { data: target } = await db
      .from("employees")
      .select("access_level")
      .eq("id", employeeId)
      .maybeSingle<{ access_level: string }>();
    if (target?.access_level === "SUPER_ADMIN") return { ok: false, error: "notAllowed" };
  }
  const { data, error } = await db
    .from("conversation_members")
    .update({ role: on ? "admin" : "member" })
    .eq("conversation_id", conversationId)
    .eq("employee_id", employeeId)
    .is("left_at", null)
    .select("employee_id");
  if (error) return fail("set admin", error.message);
  if (!data?.length) return { ok: false, error: "notFound" };
  await systemMessage(db, conversationId, actor.id, {
    e: "admin",
    by: actor.id,
    who: employeeId,
    on,
  });
  return { ok: true };
}

export const groupInfoInput = z.object({
  title: z.string().trim().min(1, "nameRequired").max(80),
  description: z.string().trim().max(500).default(""),
});

export async function updateGroupInfo(
  actor: CurrentEmployee,
  conversationId: string,
  raw: z.input<typeof groupInfoInput>,
): Promise<GroupResult> {
  const parsed = groupInfoInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "nameRequired" };
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.rename) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("conversations")
    .update({ title: parsed.data.title, description: parsed.data.description })
    .eq("id", conversationId);
  if (error) return fail("rename group", error.message);
  if (parsed.data.title !== group.conversation.title) {
    await systemMessage(db, conversationId, actor.id, {
      e: "renamed",
      by: actor.id,
      title: parsed.data.title,
    });
  }
  return { ok: true };
}

/**
 * Archive a custom group for everyone (owner, 2026-11-24): it drops off every member's
 * chat list, but leaders (who may un-archive it) still see it and nothing is deleted.
 */
export async function setGroupArchived(
  actor: CurrentEmployee,
  conversationId: string,
  archived: boolean,
): Promise<GroupResult> {
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.archive) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("conversations")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", conversationId);
  if (error) return fail("archive group", error.message);
  await systemMessage(db, conversationId, actor.id, {
    e: archived ? "archived" : "unarchived",
    by: actor.id,
  });
  return { ok: true };
}

/** Leave a normal group. If the last admin leaves, the longest-standing member becomes admin. */
export async function leaveGroup(
  actor: CurrentEmployee,
  conversationId: string,
): Promise<GroupResult> {
  const db = createServiceClient(actor.id);
  const group = await loadGroup(db, actor, conversationId);
  if (!group) return { ok: false, error: "notFound" };
  if (!group.powers.leave) return { ok: false, error: "notAllowed" };

  const { error } = await db
    .from("conversation_members")
    .update({ left_at: new Date().toISOString(), role: "member" })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actor.id);
  if (error) return fail("leave group", error.message);

  const { data: everyone, error: everyoneError } = await db
    .from("conversation_members")
    .select(
      "employee_id, role, employee:employees!conversation_members_employee_id_fkey!inner(access_level)",
    )
    .eq("conversation_id", conversationId)
    .is("left_at", null)
    .order("joined_at");
  if (everyoneError) console.error("Could not list remaining members:", everyoneError.message);
  // The Super Admin is admin of every group but doesn't run it day to day: if no one
  // else is admin, the longest member takes over.
  const rest = (everyone ?? []).filter(
    (m) => (m.employee as unknown as { access_level: string }).access_level !== "SUPER_ADMIN",
  );
  if (rest.length && !rest.some((m) => m.role === "admin")) {
    await db
      .from("conversation_members")
      .update({ role: "admin" })
      .eq("conversation_id", conversationId)
      .eq("employee_id", rest[0]!.employee_id as string);
  }
  await systemMessage(db, conversationId, actor.id, { e: "left", who: actor.id });
  return { ok: true };
}

/** Called when a group is made: the maker is its admin and the chat says so. */
export async function markGroupCreated(db: Db, conversationId: string, actorId: string) {
  await db
    .from("conversation_members")
    .update({ role: "admin" })
    .eq("conversation_id", conversationId)
    .eq("employee_id", actorId);
  await systemMessage(db, conversationId, actorId, { e: "created", by: actorId });
}

function fail(what: string, message?: string): { ok: false; error: GroupError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
