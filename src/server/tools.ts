import "server-only";
import { z } from "zod";
import {
  canDecideToolAccess,
  canManageTools,
  canRequestTool,
  canSeeLoginDirectly,
} from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { notify, type Alert } from "./notify";

/**
 * Department tools and their logins. Writes: zod → permission rules → service-role
 * client naming the actor. Passwords go to / come from Supabase Vault only
 * (tool_login_set / tool_login_get); they are never logged or put in alerts.
 */

export type ToolError =
  | "notAllowed"
  | "notFound"
  | "nameRequired"
  | "linkInvalid"
  | "alreadyAsked"
  | "noLogin"
  | "generic";
export type ToolResult = { ok: true; id?: string } | { ok: false; error: ToolError };

type Db = ReturnType<typeof createServiceClient>;
const uuid = z.uuid();

const optionalText = (max: number) => z.string().trim().max(max).default("");
const link = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "linkInvalid")
  .default("");

export const toolInput = z.object({
  id: uuid.nullable().default(null),
  teamId: uuid,
  name: z.string().trim().min(1, "nameRequired").max(120),
  website: link,
  plan: optionalText(120),
  priceAmount: z.number().min(0).max(100_000_000).nullable().default(null),
  pricePeriod: z.enum(["month", "year", "one_time", "free"]).default("month"),
  renewalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  seats: z.number().int().min(0).max(10000).nullable().default(null),
  ownerId: uuid.nullable().default(null),
  notes: optionalText(2000),
  /** Leave both empty to keep the stored login. */
  username: optionalText(300),
  password: z.string().max(500).default(""),
});

async function loadTool(db: Db, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("tools")
    .select("id, team_id, name, status, has_login, created_by")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      team_id: string;
      name: string;
      status: string;
      has_login: boolean;
      created_by: string;
    }>();
  return data;
}

/** HODs of a team (they get requests and suggestions). */
async function hodsOf(db: Db, teamId: string) {
  const { data } = await db
    .from("team_leads")
    .select("employee_id, employee:employees!inner(active)")
    .eq("team_id", teamId)
    .is("removed_at", null)
    .eq("employee.active", true);
  return (data ?? []).map((r) => r.employee_id as string);
}

function firstError(error: z.ZodError): ToolError {
  const message = error.issues[0]?.message;
  return message === "nameRequired" || message === "linkInvalid" ? message : "generic";
}

// ---------------------------------------------------------------------------
// Tools: add / edit (HOD, Admin, Super Admin), suggest (team), decide, archive
// ---------------------------------------------------------------------------

export async function saveTool(
  actor: CurrentEmployee,
  raw: z.input<typeof toolInput>,
): Promise<ToolResult> {
  const parsed = toolInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);

  if (input.id) {
    const existing = await loadTool(db, input.id);
    if (!existing) return { ok: false, error: "notFound" };
    if (!canManageTools(actor, existing.team_id)) return { ok: false, error: "notAllowed" };
  }
  if (!canManageTools(actor, input.teamId)) return { ok: false, error: "notAllowed" };

  const row = {
    team_id: input.teamId,
    name: input.name,
    website: input.website,
    plan: input.plan,
    price_amount: input.pricePeriod === "free" ? 0 : input.priceAmount,
    price_period: input.pricePeriod,
    renewal_date: input.renewalDate,
    seats: input.seats,
    owner_id: input.ownerId,
    notes: input.notes,
  };
  const { data, error } = input.id
    ? await db
        .from("tools")
        .update({ ...row, status: "active" })
        .eq("id", input.id)
        .select("id")
        .single<{ id: string }>()
    : await db
        .from("tools")
        .insert({
          ...row,
          created_by: actor.id,
          decided_by: actor.id,
          decided_at: new Date().toISOString(),
        })
        .select("id")
        .single<{ id: string }>();
  if (error || !data) return fail("save tool", error?.message);

  if (input.username || input.password) {
    let username = input.username;
    let password = input.password;
    // Changing only one of the two keeps the other.
    if (!username || !password) {
      const { data: current } = await db.rpc("tool_login_get", { p_tool: data.id });
      const old = (current as { username: string; password: string }[] | null)?.[0];
      username ||= old?.username ?? "";
      password ||= old?.password ?? "";
    }
    const { error: loginError } = await db.rpc("tool_login_set", {
      p_tool: data.id,
      p_username: username,
      p_password: password,
    });
    if (loginError) return fail("save login", loginError.message);
  }
  return { ok: true, id: data.id };
}

export const suggestInput = z.object({
  teamId: uuid,
  name: z.string().trim().min(1, "nameRequired").max(120),
  website: link,
  reason: optionalText(1000),
  priceAmount: z.number().min(0).max(100_000_000).nullable().default(null),
});

/** Anyone in the team can suggest a tool; the HOD approves or declines. */
export async function suggestTool(
  actor: CurrentEmployee,
  raw: z.input<typeof suggestInput>,
): Promise<ToolResult> {
  const parsed = suggestInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  if (!canRequestTool(actor, input.teamId)) return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("tools")
    .insert({
      team_id: input.teamId,
      name: input.name,
      website: input.website,
      reason: input.reason,
      price_amount: input.priceAmount,
      status: "suggested",
      created_by: actor.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail("suggest tool", error?.message);
  await notify(
    db,
    actor.id,
    (await hodsOf(db, input.teamId)).map((to) => ({
      to,
      kind: "tool_suggested" as const,
      link: "/tools",
      params: { from: actor.name, tool: input.name },
    })),
  );
  return { ok: true, id: data.id };
}

export async function decideSuggestion(
  actor: CurrentEmployee,
  toolId: string,
  approve: boolean,
): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status !== "suggested") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, tool.team_id)) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("tools")
    .update({
      status: approve ? "active" : "declined",
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", toolId);
  if (error) return fail("decide suggestion", error.message);
  await notify(db, actor.id, [
    {
      to: tool.created_by,
      kind: approve ? "tool_suggestion_approved" : "tool_suggestion_declined",
      link: "/tools",
      params: { from: actor.name, tool: tool.name },
    },
  ]);
  return { ok: true };
}

/** Archive (never delete). Anyone's access to it ends. */
export async function archiveTool(actor: CurrentEmployee, toolId: string): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status === "archived") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, tool.team_id)) return { ok: false, error: "notAllowed" };
  const { error } = await db.from("tools").update({ status: "archived" }).eq("id", toolId);
  if (error) return fail("archive tool", error.message);
  await db
    .from("tool_access")
    .update({ status: "revoked" })
    .eq("tool_id", toolId)
    .in("status", ["pending", "approved"]);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Access: ask → HOD approves (1 day / 1 week / always) → show login
// ---------------------------------------------------------------------------

export async function requestToolAccess(
  actor: CurrentEmployee,
  toolId: string,
  reason: string,
): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status !== "active") return { ok: false, error: "notFound" };
  if (!canRequestTool(actor, tool.team_id)) return { ok: false, error: "notAllowed" };

  const { data, error } = await db
    .from("tool_access")
    .insert({ tool_id: toolId, employee_id: actor.id, reason: reason.trim().slice(0, 500) })
    .select("id")
    .single<{ id: string }>();
  if (error) {
    return error.code === "23505"
      ? { ok: false, error: "alreadyAsked" }
      : fail("ask access", error.message);
  }
  await notify(
    db,
    actor.id,
    (await hodsOf(db, tool.team_id)).map((to) => ({
      to,
      kind: "tool_access_requested" as const,
      link: "/tools",
      params: { from: actor.name, tool: tool.name, text: reason.trim() },
      tag: `tool-request-${data!.id}`,
    })),
  );
  return { ok: true, id: data!.id };
}

const DURATION_MS = { day: 86_400_000, week: 7 * 86_400_000 } as const;

export async function decideToolAccess(
  actor: CurrentEmployee,
  accessId: string,
  approve: boolean,
  duration: "day" | "week" | "always",
  note: string,
): Promise<ToolResult> {
  if (!uuid.safeParse(accessId).success) return { ok: false, error: "notFound" };
  if (!["day", "week", "always"].includes(duration)) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  const { data: access } = await db
    .from("tool_access")
    .select("id, tool_id, employee_id, status, tool:tools!inner(team_id, name)")
    .eq("id", accessId)
    .maybeSingle<{
      id: string;
      tool_id: string;
      employee_id: string;
      status: string;
      tool: { team_id: string; name: string };
    }>();
  if (!access || access.status !== "pending") return { ok: false, error: "notFound" };
  if (!canDecideToolAccess(actor, access.tool.team_id)) return { ok: false, error: "notAllowed" };

  const now = Date.now();
  const { error } = await db
    .from("tool_access")
    .update({
      status: approve ? "approved" : "declined",
      duration: approve ? duration : null,
      expires_at:
        approve && duration !== "always"
          ? new Date(now + DURATION_MS[duration]).toISOString()
          : null,
      decided_by: actor.id,
      decided_at: new Date(now).toISOString(),
      decision_note: note.trim().slice(0, 500),
    })
    .eq("id", accessId)
    .eq("status", "pending");
  if (error) return fail("decide access", error.message);

  await notify(db, actor.id, [
    {
      to: access.employee_id,
      kind: approve ? "tool_access_approved" : "tool_access_declined",
      link: "/tools",
      params: { from: actor.name, tool: access.tool.name, note: note.trim() },
    },
  ]);
  return { ok: true };
}

/**
 * Shows a login: the team's HOD / Super Admin, or someone with approved access that
 * has not run out. Every showing is recorded (tool_reveals).
 */
export async function revealToolLogin(
  actor: CurrentEmployee,
  toolId: string,
): Promise<{ ok: true; username: string; password: string } | { ok: false; error: ToolError }> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status !== "active") return { ok: false, error: "notFound" };
  if (!tool.has_login) return { ok: false, error: "noLogin" };

  let allowed = canSeeLoginDirectly(actor, tool.team_id);
  if (!allowed) {
    const { data } = await db
      .from("tool_access")
      .select("id, expires_at")
      .eq("tool_id", toolId)
      .eq("employee_id", actor.id)
      .eq("status", "approved");
    allowed = (data ?? []).some(
      (a) => !a.expires_at || new Date(a.expires_at as string).getTime() > Date.now(),
    );
  }
  if (!allowed) return { ok: false, error: "notAllowed" };

  const { error: logError } = await db
    .from("tool_reveals")
    .insert({ tool_id: toolId, employee_id: actor.id });
  if (logError) return fail("record login shown", logError.message);
  const { data: login, error } = await db.rpc("tool_login_get", { p_tool: toolId });
  const row = (login as { username: string; password: string }[] | null)?.[0];
  if (error || !row) return { ok: false, error: "noLogin" };
  return { ok: true, username: row.username, password: row.password };
}

// ---------------------------------------------------------------------------
// The 5-minute timer: run out, send on to the manager, switched-off people, renewals
// ---------------------------------------------------------------------------

export async function toolsHousekeeping(db: Db, now: Date) {
  const nowIso = now.toISOString();
  const alerts: Alert[] = [];

  // Approved access whose day / week is over.
  await db
    .from("tool_access")
    .update({ status: "expired" })
    .eq("status", "approved")
    .lt("expires_at", nowIso);

  // Not answered in 30 minutes → also to the Manager.
  const { data: waiting } = await db
    .from("tool_access")
    .update({ escalated_at: nowIso })
    .eq("status", "pending")
    .is("escalated_at", null)
    .lt("requested_at", new Date(now.getTime() - 30 * 60_000).toISOString())
    .select("id, employee_id, tool:tools!inner(name)");
  if (waiting?.length) {
    const { data: managers } = await db
      .from("employees")
      .select("id")
      .eq("access_level", "MANAGER")
      .eq("active", true);
    const names = await nameMap(
      db,
      waiting.map((w) => w.employee_id as string),
    );
    for (const w of waiting) {
      for (const m of managers ?? []) {
        alerts.push({
          to: m.id as string,
          kind: "tool_access_requested",
          link: "/tools",
          params: {
            from: names.get(w.employee_id as string) ?? "",
            tool: (w.tool as unknown as { name: string }).name,
            text: "",
          },
        });
      }
    }
  }

  // People switched off: their access ends; the HOD is told which logins to change.
  const { data: gone } = await db
    .from("tool_access")
    .select(
      "id, tool_id, employee_id, tool:tools!inner(team_id, name), employee:employees!inner(name, active)",
    )
    .in("status", ["approved", "pending"])
    .eq("employee.active", false);
  if (gone?.length) {
    await db
      .from("tool_access")
      .update({ status: "revoked" })
      .in(
        "id",
        gone.map((g) => g.id as string),
      );
    const byTeam = new Map<string, { tools: Set<string>; people: Set<string> }>();
    for (const g of gone) {
      const tool = g.tool as unknown as { team_id: string; name: string };
      const entry = byTeam.get(tool.team_id) ?? { tools: new Set(), people: new Set() };
      entry.tools.add(tool.name);
      entry.people.add((g.employee as unknown as { name: string }).name);
      byTeam.set(tool.team_id, entry);
    }
    for (const [teamId, entry] of byTeam) {
      for (const to of await hodsOf(db, teamId)) {
        alerts.push({
          to,
          kind: "tool_change_passwords",
          link: "/tools",
          params: { tool: [...entry.tools].join(", "), from: [...entry.people].join(", ") },
        });
      }
    }
  }

  // Renewal in the next 7 days → the HOD and the Admins, once per renewal date.
  const today = now.toISOString().slice(0, 10);
  const in7 = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  const { data: renewals } = await db
    .from("tools")
    .select("id, team_id, name, renewal_date, renewal_alerted_for, price_amount")
    .eq("status", "active")
    .gte("renewal_date", today)
    .lte("renewal_date", in7);
  const due = (renewals ?? []).filter((r) => r.renewal_alerted_for !== r.renewal_date);
  if (due.length) {
    const { data: top } = await db
      .from("employees")
      .select("id")
      .in("access_level", ["FOUNDER", "SUPER_ADMIN"])
      .eq("active", true);
    for (const r of due) {
      const to = new Set([
        ...(await hodsOf(db, r.team_id as string)),
        ...(top ?? []).map((t) => t.id as string),
      ]);
      for (const id of to) {
        alerts.push({
          to: id,
          kind: "tool_renewal",
          link: "/tools",
          params: { tool: r.name as string, date: r.renewal_date as string },
        });
      }
      await db
        .from("tools")
        .update({ renewal_alerted_for: r.renewal_date })
        .eq("id", r.id as string);
    }
  }

  if (alerts.length) await notify(db, "system", alerts);
  return { escalated: waiting?.length ?? 0, revoked: gone?.length ?? 0, renewals: due.length };
}

async function nameMap(db: Db, ids: string[]) {
  const { data } = await db
    .from("employees")
    .select("id, name")
    .in("id", [...new Set(ids)]);
  return new Map((data ?? []).map((e) => [e.id as string, e.name as string]));
}

function fail(what: string, message?: string): { ok: false; error: ToolError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
