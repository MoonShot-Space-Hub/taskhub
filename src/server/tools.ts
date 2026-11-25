import "server-only";
import { z } from "zod";
import {
  canDecideToolAccess,
  canManageTools,
  canRequestTool,
  canSeeLoginDirectly,
} from "@/lib/permissions";
import { addDays, istDate, istHour } from "@/lib/dates";
import type { CurrentEmployee } from "@/lib/session";
import { dueRenewalStages, type RenewalStage } from "@/lib/tool-renewals";
import { createServiceClient } from "@/lib/supabase/admin";
import { notify, type Alert } from "./notify";

/**
 * Tools & Credentials: one company page run by the AI Automation team. A tool has one
 * or more accounts; each account's login (user id, password, other details) lives in
 * Supabase Vault only (tool_account_login_set / _get) and is never logged or put in
 * alerts. Writes: zod → permission rules → service-role client naming the actor.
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
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "linkInvalid")
  .default("");
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .default(null);

/** The AI Automation team (app setting "tools_team"). */
export async function toolsTeamId(db: Db): Promise<string | null> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle<{ value: string }>();
  return typeof data?.value === "string" && uuid.safeParse(data.value).success ? data.value : null;
}

/** Who answers requests: the AI Automation team (incl. its HOD) and the Manager. */
async function deciders(db: Db, teamId: string | null) {
  const ids = new Set<string>();
  if (teamId) {
    const [{ data: main }, { data: extra }, { data: leads }] = await Promise.all([
      db.from("employees").select("id").eq("main_team_id", teamId).eq("active", true),
      db
        .from("employee_teams")
        .select("employee_id, employee:employees!inner(active)")
        .eq("team_id", teamId)
        .is("removed_at", null)
        .eq("employee.active", true),
      db
        .from("team_leads")
        .select("employee_id, employee:employees!inner(active)")
        .eq("team_id", teamId)
        .is("removed_at", null)
        .eq("employee.active", true),
    ]);
    for (const r of main ?? []) ids.add(r.id as string);
    for (const r of [...(extra ?? []), ...(leads ?? [])]) ids.add(r.employee_id as string);
  }
  const { data: managers } = await db
    .from("employees")
    .select("id")
    .eq("access_level", "MANAGER")
    .eq("active", true);
  for (const m of managers ?? []) ids.add(m.id as string);
  return [...ids];
}

async function loadTool(db: Db, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("tools")
    .select("id, team_id, name, status, created_by")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      team_id: string;
      name: string;
      status: string;
      created_by: string;
    }>();
  return data;
}

async function loadAccount(db: Db, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("tool_accounts")
    .select("id, tool_id, label, status, has_login, tool:tools!inner(name, status)")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      tool_id: string;
      label: string;
      status: string;
      has_login: boolean;
      tool: { name: string; status: string };
    }>();
  return data;
}

function firstError(error: z.ZodError): ToolError {
  const message = error.issues[0]?.message;
  return message === "nameRequired" || message === "linkInvalid" ? message : "generic";
}

// ---------------------------------------------------------------------------
// Tools: add / edit / archive (keepers), suggest (anyone), decide suggestions
// ---------------------------------------------------------------------------

export const toolInput = z.object({
  id: uuid.nullable().default(null),
  /** Departments that use it (the first one is its main department). */
  teamIds: z.array(uuid).min(1).max(20),
  name: z.string().trim().min(1, "nameRequired").max(120),
  website: link,
  notes: optionalText(2000),
});

/**
 * Keeps a "who / which" list (departments of a tool, people of an account) in step
 * with what was chosen: new ones are added, dropped ones get removed_at (never deleted).
 * Returns the ids before and after.
 */
async function syncList(
  db: Db,
  table: "tool_teams" | "tool_account_people" | "tool_account_teams",
  ownerColumn: "tool_id" | "account_id",
  ownerId: string,
  itemColumn: "team_id" | "employee_id",
  wanted: string[],
  actorId: string,
) {
  const { data } = await db
    .from(table)
    .select(`id, ${itemColumn}`)
    .eq(ownerColumn, ownerId)
    .is("removed_at", null);
  const current = (data ?? []) as unknown as Record<string, string>[];
  const before = current.map((r) => r[itemColumn]!);
  const want = [...new Set(wanted)];
  const gone = current.filter((r) => !want.includes(r[itemColumn]!)).map((r) => r.id!);
  if (gone.length) {
    await db.from(table).update({ removed_at: new Date().toISOString() }).in("id", gone);
  }
  const added = want.filter((id) => !before.includes(id));
  if (added.length) {
    await db
      .from(table)
      .insert(added.map((id) => ({ [ownerColumn]: ownerId, [itemColumn]: id, added_by: actorId })));
  }
  return { before, after: want };
}

export async function saveTool(
  actor: CurrentEmployee,
  raw: z.input<typeof toolInput>,
): Promise<ToolResult> {
  const parsed = toolInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  if (input.id && !(await loadTool(db, input.id))) return { ok: false, error: "notFound" };

  const row = {
    team_id: input.teamIds[0],
    name: input.name,
    website: input.website,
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
  await syncList(db, "tool_teams", "tool_id", data.id, "team_id", input.teamIds, actor.id);
  return { ok: true, id: data.id };
}

export const suggestInput = z.object({
  teamId: uuid,
  name: z.string().trim().min(1, "nameRequired").max(120),
  website: link,
  reason: optionalText(1000),
  priceAmount: z.number().min(0).max(100_000_000).nullable().default(null),
});

/** Anyone can suggest a tool; the AI Automation team (or Devang) adds or declines it. */
export async function suggestTool(
  actor: CurrentEmployee,
  raw: z.input<typeof suggestInput>,
): Promise<ToolResult> {
  const parsed = suggestInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canRequestTool(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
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
  await db
    .from("tool_teams")
    .insert({ tool_id: data.id, team_id: input.teamId, added_by: actor.id });
  await notify(
    db,
    actor.id,
    (await deciders(db, await toolsTeamId(db)))
      .filter((to) => to !== actor.id)
      .map((to) => ({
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
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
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
      // Tools & Credentials is keepers-only now (owner, 2026-11-24): same reason as above.
      link: "/me",
      params: { from: actor.name, tool: tool.name },
    },
  ]);
  return { ok: true };
}

/** Archive (never delete). Everyone's access to it ends. */
export async function archiveTool(actor: CurrentEmployee, toolId: string): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status === "archived") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db.from("tools").update({ status: "archived" }).eq("id", toolId);
  if (error) return fail("archive tool", error.message);
  await db
    .from("tool_accounts")
    .update({ status: "archived" })
    .eq("tool_id", toolId)
    .eq("status", "active");
  await db
    .from("tool_access")
    .update({ status: "revoked" })
    .eq("tool_id", toolId)
    .in("status", ["pending", "approved"]);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Accounts of a tool (keepers): label, plan / price / renewal, and the login
// ---------------------------------------------------------------------------

export const accountInput = z.object({
  id: uuid.nullable().default(null),
  toolId: uuid,
  label: z.string().trim().min(1, "nameRequired").max(200),
  loginUrl: link,
  authType: optionalText(100),
  plan: optionalText(120),
  priceAmount: z.number().min(0).max(100_000_000).nullable().default(null),
  pricePeriod: z.enum(["month", "year", "one_time", "free"]).default("month"),
  renewalDate: date,
  credits: optionalText(120),
  managedBy: optionalText(200),
  /** People who look after this account (tags). */
  peopleIds: z.array(uuid).max(30).default([]),
  /** Departments that use this account (tags). */
  teamIds: z.array(uuid).max(20).default([]),
  notes: optionalText(2000),
  /** Leave all three empty to keep the stored login. */
  username: optionalText(300),
  password: z.string().max(500).default(""),
  extra: z.string().max(2000).default(""),
});

export async function saveAccount(
  actor: CurrentEmployee,
  raw: z.input<typeof accountInput>,
): Promise<ToolResult> {
  const parsed = accountInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const db = createServiceClient(actor.id);
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const tool = await loadTool(db, input.toolId);
  if (!tool || tool.status === "archived") return { ok: false, error: "notFound" };
  let before: AccountFacts | null = null;
  if (input.id) {
    const existing = await loadAccount(db, input.id);
    if (!existing || existing.tool_id !== input.toolId) return { ok: false, error: "notFound" };
    before = await accountFacts(db, input.id);
  }

  const row = {
    tool_id: input.toolId,
    label: input.label,
    login_url: input.loginUrl,
    auth_type: input.authType,
    plan: input.plan,
    price_amount: input.pricePeriod === "free" ? 0 : input.priceAmount,
    price_period: input.pricePeriod,
    renewal_date: input.renewalDate,
    credits: input.credits,
    managed_by: input.managedBy,
    notes: input.notes,
  };
  const { data, error } = input.id
    ? await db
        .from("tool_accounts")
        .update({ ...row, status: "active" })
        .eq("id", input.id)
        .select("id")
        .single<{ id: string }>()
    : await db
        .from("tool_accounts")
        .insert({ ...row, created_by: actor.id })
        .select("id")
        .single<{ id: string }>();
  if (error || !data) return fail("save account", error?.message);

  // The account's story: created, renewal / plan / price changes.
  const after: AccountFacts = {
    renewal: input.renewalDate ?? "",
    plan: input.plan,
    price: priceText(input.pricePeriod === "free" ? 0 : input.priceAmount, input.pricePeriod),
  };
  const events: { kind: string; old_value: string; new_value: string }[] = before
    ? (["renewal", "plan", "price"] as const)
        .filter((k) => before![k] !== after[k])
        .map((k) => ({ kind: k, old_value: before![k], new_value: after[k] }))
    : [{ kind: "created", old_value: "", new_value: "active" }];
  // Who looks after it (tags); a change goes into the history with names.
  const people = await syncList(
    db,
    "tool_account_people",
    "account_id",
    data.id,
    "employee_id",
    input.peopleIds,
    actor.id,
  );
  const changed =
    people.before.length !== people.after.length ||
    people.after.some((id) => !people.before.includes(id));
  if (changed && (before || people.after.length)) {
    const { data: names } = await db
      .from("employees")
      .select("id, name")
      .in("id", [...new Set([...people.before, ...people.after])]);
    const nameOf = (id: string) => names?.find((n) => n.id === id)?.name ?? "—";
    events.push({
      kind: "people",
      old_value: people.before.map(nameOf).join(", ").slice(0, 300),
      new_value: people.after.map(nameOf).join(", ").slice(0, 300),
    });
  }
  // Which departments use this account.
  const teamTags = await syncList(
    db,
    "tool_account_teams",
    "account_id",
    data.id,
    "team_id",
    input.teamIds,
    actor.id,
  );
  const teamsChanged =
    teamTags.before.length !== teamTags.after.length ||
    teamTags.after.some((id) => !teamTags.before.includes(id));
  if (teamsChanged && (before || teamTags.after.length)) {
    const { data: teamRows } = await db
      .from("teams")
      .select("id, name")
      .in("id", [...new Set([...teamTags.before, ...teamTags.after])]);
    const teamName = (id: string) => teamRows?.find((x) => x.id === id)?.name ?? "—";
    events.push({
      kind: "teams",
      old_value: teamTags.before.map(teamName).join(", ").slice(0, 300),
      new_value: teamTags.after.map(teamName).join(", ").slice(0, 300),
    });
  }
  if (events.length) {
    await db
      .from("tool_account_events")
      .insert(events.map((e) => ({ ...e, account_id: data.id, employee_id: actor.id })));
  }

  if (input.username || input.password || input.extra) {
    // Changing one part keeps the others.
    const { data: current } = await db.rpc("tool_account_login_get", { p_account: data.id });
    const old = (current as { username: string; password: string; extra: string }[] | null)?.[0];
    const { error: loginError } = await db.rpc("tool_account_login_set", {
      p_account: data.id,
      p_username: input.username || old?.username || "",
      p_password: input.password || old?.password || "",
      p_extra: input.extra || old?.extra || "",
    });
    if (loginError) return fail("save login", loginError.message);
  }
  return { ok: true, id: data.id };
}

type AccountFacts = { renewal: string; plan: string; price: string };

function priceText(amount: number | null, period: string) {
  if (period === "free") return "free";
  return amount === null ? "" : `${amount} / ${period}`;
}

async function accountFacts(db: Db, id: string): Promise<AccountFacts> {
  const { data } = await db
    .from("tool_accounts")
    .select("renewal_date, plan, price_amount, price_period")
    .eq("id", id)
    .single<{
      renewal_date: string | null;
      plan: string;
      price_amount: number | null;
      price_period: string;
    }>();
  return {
    renewal: data?.renewal_date ?? "",
    plan: data?.plan ?? "",
    price: priceText(
      data?.price_amount === null ? null : Number(data?.price_amount),
      data?.price_period ?? "",
    ),
  };
}

export const SUBSCRIPTIONS = ["active", "paused", "cancelled"] as const;
export type Subscription = (typeof SUBSCRIPTIONS)[number];

/**
 * Continue / pause / cancel / start again. Every change is kept with who, when and why,
 * so a tool stopped now and started months later still has its story.
 */
export async function setSubscription(
  actor: CurrentEmployee,
  accountId: string,
  status: Subscription,
  note: string,
): Promise<ToolResult> {
  if (!SUBSCRIPTIONS.includes(status)) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const account = await loadAccount(db, accountId);
  if (!account || account.status !== "active") return { ok: false, error: "notFound" };
  const { data: current } = await db
    .from("tool_accounts")
    .select("subscription")
    .eq("id", accountId)
    .single<{ subscription: Subscription }>();
  if (current?.subscription === status) return { ok: true };
  const { error } = await db
    .from("tool_accounts")
    .update({ subscription: status, subscription_changed_at: new Date().toISOString() })
    .eq("id", accountId);
  if (error) return fail("change subscription", error.message);
  await db.from("tool_account_events").insert({
    account_id: accountId,
    employee_id: actor.id,
    kind: "status",
    old_value: current?.subscription ?? "",
    new_value: status,
    note: note.trim().slice(0, 500),
  });
  return { ok: true };
}

export async function archiveAccount(
  actor: CurrentEmployee,
  accountId: string,
): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const account = await loadAccount(db, accountId);
  if (!account || account.status !== "active") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db
    .from("tool_accounts")
    .update({ status: "archived" })
    .eq("id", accountId);
  return error ? fail("archive account", error.message) : { ok: true };
}

/** Bring an archived account back (its saved login comes back with it). */
export async function restoreAccount(
  actor: CurrentEmployee,
  accountId: string,
): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const account = await loadAccount(db, accountId);
  if (!account || account.status !== "archived") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  if (account.tool.status === "archived") {
    await db.from("tools").update({ status: "active" }).eq("id", account.tool_id);
  }
  const { error } = await db.from("tool_accounts").update({ status: "active" }).eq("id", accountId);
  return error ? fail("restore account", error.message) : { ok: true };
}

/** Bring an archived tool back (its accounts stay archived until restored one by one). */
export async function restoreTool(actor: CurrentEmployee, toolId: string): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status !== "archived") return { ok: false, error: "notFound" };
  if (!canManageTools(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const { error } = await db.from("tools").update({ status: "active" }).eq("id", toolId);
  return error ? fail("restore tool", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Access: ask → AI Automation / the Manager approves → show logins (until taken back)
// ---------------------------------------------------------------------------

export async function requestToolAccess(
  actor: CurrentEmployee,
  toolId: string,
  reason: string,
): Promise<ToolResult> {
  const db = createServiceClient(actor.id);
  const tool = await loadTool(db, toolId);
  if (!tool || tool.status !== "active") return { ok: false, error: "notFound" };
  if (!canRequestTool(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };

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
    (await deciders(db, await toolsTeamId(db)))
      .filter((to) => to !== actor.id)
      .map((to) => ({
        to,
        kind: "tool_access_requested" as const,
        link: "/tools",
        params: { from: actor.name, tool: tool.name, text: reason.trim() },
        tag: `tool-request-${data!.id}`,
      })),
  );
  return { ok: true, id: data!.id };
}

/** Approve (lasts until taken back) or decline with a note. */
export async function decideToolAccess(
  actor: CurrentEmployee,
  accessId: string,
  approve: boolean,
  note: string,
): Promise<ToolResult> {
  if (!uuid.safeParse(accessId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  if (!canDecideToolAccess(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const { data: access } = await db
    .from("tool_access")
    .select("id, employee_id, status, tool:tools!inner(name)")
    .eq("id", accessId)
    .maybeSingle<{ id: string; employee_id: string; status: string; tool: { name: string } }>();
  if (!access || access.status !== "pending") return { ok: false, error: "notFound" };

  const { error } = await db
    .from("tool_access")
    .update({
      status: approve ? "approved" : "declined",
      duration: approve ? "always" : null,
      expires_at: null,
      decided_by: actor.id,
      decided_at: new Date().toISOString(),
      decision_note: note.trim().slice(0, 500),
    })
    .eq("id", accessId)
    .eq("status", "pending");
  if (error) return fail("decide access", error.message);

  await notify(db, actor.id, [
    {
      to: access.employee_id,
      kind: approve ? "tool_access_approved" : "tool_access_declined",
      // Tools & Credentials is keepers-only now, so don't link someone who asked for
      // access to a page they may not be able to open (owner, 2026-11-24).
      link: "/me",
      params: { from: actor.name, tool: access.tool.name, note: note.trim() },
    },
  ]);
  return { ok: true };
}

/** "Take back": the person can no longer see this tool's logins. */
export async function revokeToolAccess(
  actor: CurrentEmployee,
  accessId: string,
): Promise<ToolResult> {
  if (!uuid.safeParse(accessId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  if (!canDecideToolAccess(actor, await toolsTeamId(db))) return { ok: false, error: "notAllowed" };
  const { data } = await db
    .from("tool_access")
    .update({ status: "revoked", decided_by: actor.id, decided_at: new Date().toISOString() })
    .eq("id", accessId)
    .eq("status", "approved")
    .select("employee_id, tool:tools!inner(name)");
  const row = data?.[0];
  if (!row) return { ok: false, error: "notFound" };
  await notify(db, actor.id, [
    {
      to: row.employee_id as string,
      kind: "tool_access_revoked",
      // Tools & Credentials is keepers-only now (owner, 2026-11-24): same reason as above.
      link: "/me",
      params: { from: actor.name, tool: (row.tool as unknown as { name: string }).name },
    },
  ]);
  return { ok: true };
}

/**
 * Shows one account's login: tools keepers, or someone with approved access to the
 * tool. Every showing is recorded (tool_reveals).
 */
export async function revealAccountLogin(
  actor: CurrentEmployee,
  accountId: string,
): Promise<
  { ok: true; username: string; password: string; extra: string } | { ok: false; error: ToolError }
> {
  const db = createServiceClient(actor.id);
  const account = await loadAccount(db, accountId);
  if (!account || account.status !== "active" || account.tool.status !== "active") {
    return { ok: false, error: "notFound" };
  }
  if (!account.has_login) return { ok: false, error: "noLogin" };

  let allowed = canSeeLoginDirectly(actor, await toolsTeamId(db));
  if (!allowed) {
    const { data } = await db
      .from("tool_access")
      .select("id, expires_at")
      .eq("tool_id", account.tool_id)
      .eq("employee_id", actor.id)
      .eq("status", "approved");
    allowed = (data ?? []).some(
      (a) => !a.expires_at || new Date(a.expires_at as string).getTime() > Date.now(),
    );
  }
  if (!allowed) return { ok: false, error: "notAllowed" };

  const { error: logError } = await db
    .from("tool_reveals")
    .insert({ tool_id: account.tool_id, account_id: account.id, employee_id: actor.id });
  if (logError) return fail("record login shown", logError.message);
  const { data: login, error } = await db.rpc("tool_account_login_get", { p_account: account.id });
  const row = (login as { username: string; password: string; extra: string }[] | null)?.[0];
  if (error || !row) return { ok: false, error: "noLogin" };
  return { ok: true, username: row.username, password: row.password, extra: row.extra };
}

// ---------------------------------------------------------------------------
// The 5-minute timer: old timed access, switched-off people, renewals
// ---------------------------------------------------------------------------

export async function toolsHousekeeping(db: Db, now: Date) {
  const nowIso = now.toISOString();
  const alerts: Alert[] = [];
  const keepers = await deciders(db, await toolsTeamId(db));

  // Access given for a day / week before the "until taken back" rule.
  await db
    .from("tool_access")
    .update({ status: "expired" })
    .eq("status", "approved")
    .lt("expires_at", nowIso);

  // People switched off: their access ends; keepers are told which logins to change.
  const { data: gone } = await db
    .from("tool_access")
    .select("id, tool:tools!inner(name), employee:employees!inner(name, active)")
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
    const tools = new Set(gone.map((g) => (g.tool as unknown as { name: string }).name));
    const people = new Set(gone.map((g) => (g.employee as unknown as { name: string }).name));
    for (const to of keepers) {
      alerts.push({
        to,
        kind: "tool_change_passwords",
        link: "/tools",
        params: { tool: [...tools].join(", "), from: [...people].join(", ") },
      });
    }
  }

  // Renewals (India time, Active accounts only): the day before at 11:00, the day
  // before at 18:00, and on the day at 11:00 → HODs of the account's departments (else
  // the tool's main department), the AI Automation team and the Manager.
  const today = istDate(now);
  const hour = istHour(now);
  let reminded = 0;
  if (hour >= 11) {
    const { data: renewals } = await db
      .from("tool_accounts")
      .select(
        "id, label, renewal_date, renewal_alert_1d, renewal_alert_eve, renewal_alert_day, tool:tools!inner(name, status, team_id)",
      )
      .eq("status", "active")
      .eq("subscription", "active")
      .eq("tool.status", "active")
      .in("renewal_date", [today, addDays(today, 1)]);
    for (const r of renewals ?? []) {
      const date = r.renewal_date as string;
      // Every stage whose time has come and was not sent yet; only the latest is sent.
      const stages = dueRenewalStages(date, today, hour, {
        "1d": r.renewal_alert_1d as string | null,
        eve: r.renewal_alert_eve as string | null,
        day: r.renewal_alert_day as string | null,
      });
      if (!stages.length) continue;
      const stage = stages[stages.length - 1]!;
      const tool = r.tool as unknown as { name: string; team_id: string };
      const { data: tags } = await db
        .from("tool_account_teams")
        .select("team_id")
        .eq("account_id", r.id as string)
        .is("removed_at", null);
      const teamIds = tags?.length ? tags.map((x) => x.team_id as string) : [tool.team_id];
      const hods = (await Promise.all(teamIds.map((id) => hodsOf(db, id)))).flat();
      for (const id of new Set([...keepers, ...hods])) {
        alerts.push({
          to: id,
          kind:
            stage === "day"
              ? "tool_renewal_today"
              : stage === "eve"
                ? "tool_renewal_evening"
                : "tool_renewal_1d",
          link: "/tools",
          params: { tool: `${tool.name} (${r.label as string})`, date },
          tag: `tool-renewal-${r.id as string}`,
        });
      }
      await db
        .from("tool_accounts")
        .update(Object.fromEntries(stages.map((x) => [STAGE_COLUMN[x], date])))
        .eq("id", r.id as string);
      reminded += 1;
    }
  }

  if (alerts.length) await notify(db, "system", alerts);
  return { revoked: gone?.length ?? 0, renewals: reminded };
}

const STAGE_COLUMN: Record<RenewalStage, string> = {
  "1d": "renewal_alert_1d",
  eve: "renewal_alert_eve",
  day: "renewal_alert_day",
};

/** HODs of a team (renewal reminders for that team's tools). */
async function hodsOf(db: Db, teamId: string) {
  const { data } = await db
    .from("team_leads")
    .select("employee_id, employee:employees!inner(active)")
    .eq("team_id", teamId)
    .is("removed_at", null)
    .eq("employee.active", true);
  return (data ?? []).map((r) => r.employee_id as string);
}

function fail(what: string, message?: string): { ok: false; error: ToolError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
