import "server-only";
import { hasCompanyView, isToolsKeeper, type Person } from "@/lib/permissions";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";

/** Tool reads through the signed-in person's session (Row Level Security decides). */

/** The AI Automation team's id (app setting "tools_team"), for `isToolsKeeper` checks. */
export async function loadToolsTeamId(): Promise<string | null> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "tools_team")
    .maybeSingle();
  return typeof data?.value === "string" ? data.value : null;
}

export type PricePeriod = "month" | "year" | "one_time" | "free";

export type ToolAccount = {
  id: string;
  toolId: string;
  label: string;
  loginUrl: string;
  authType: string;
  plan: string;
  priceAmount: number | null;
  pricePeriod: PricePeriod;
  renewalDate: string | null;
  credits: string;
  managedBy: string;
  notes: string;
  hasLogin: boolean;
  /** People who look after it (tags). */
  peopleIds: string[];
  /** Departments using this account (tags). */
  teamIds: string[];
  subscription: "active" | "paused" | "cancelled";
  subscriptionChangedAt: string | null;
  /** Keepers and leaders: newest first. */
  events: ToolAccountEvent[];
};

export type ToolAccountEvent = {
  id: number;
  employeeId: string | null;
  kind: "created" | "status" | "renewal" | "plan" | "price" | "people" | "teams";
  oldValue: string;
  newValue: string;
  note: string;
  createdAt: string;
};

export type Tool = {
  id: string;
  teamId: string;
  name: string;
  website: string;
  notes: string;
  status: "active" | "suggested" | "declined" | "archived";
  reason: string;
  createdBy: string;
  /** Departments using it (main one first). */
  teamIds: string[];
  accounts: ToolAccount[];
};

export type ToolAccess = {
  id: string;
  toolId: string;
  employeeId: string;
  status: "pending" | "approved" | "declined" | "expired" | "revoked";
  reason: string;
  requestedAt: string;
  expiresAt: string | null;
  decisionNote: string;
};

/** Account columns only keepers and company leaders get (notes: keepers only). */
const PRIVATE_ACCOUNT_COLUMNS =
  "id, plan, price_amount, price_period, renewal_date, credits, notes";

export async function loadTools(me: Person): Promise<{
  tools: Tool[];
  access: ToolAccess[];
  reveals90d: Record<string, number>;
  toolsTeamId: string | null;
  keeper: boolean;
  seePrices: boolean;
}> {
  const supabase = await createSessionClient();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [
    { data: tools },
    { data: accounts },
    { data: access },
    { data: reveals },
    { data: setting },
    { data: events },
    { data: toolTeams },
    { data: accountPeople },
    { data: accountTeams },
  ] = await Promise.all([
    supabase
      .from("tools")
      .select("id, team_id, name, website, notes, status, reason, created_by")
      .neq("status", "archived")
      .order("name"),
    supabase
      .from("tool_accounts")
      .select(
        "id, tool_id, label, login_url, auth_type, managed_by, has_login, subscription, subscription_changed_at",
      )
      .eq("status", "active")
      .order("created_at"),
    // Page by page: one read stops at 1,000 rows (a .limit(3000) silently got 1,000).
    fetchAll((from, to) =>
      supabase
        .from("tool_access")
        .select("id, tool_id, employee_id, status, reason, requested_at, expires_at, decision_note")
        .order("requested_at", { ascending: false })
        .order("id")
        .range(from, to),
    ).then((data) => ({ data })),
    fetchAll((from, to) =>
      supabase
        .from("tool_reveals")
        .select("id, tool_id")
        .gte("created_at", since)
        .order("id")
        .range(from, to),
    ).then((data) => ({ data })),
    supabase.from("app_settings").select("value").eq("key", "tools_team").maybeSingle(),
    // Row Level Security: only keepers and leaders get rows.
    fetchAll((from, to) =>
      supabase
        .from("tool_account_events")
        .select("id, account_id, employee_id, kind, old_value, new_value, note, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ).then((data) => ({ data })),
    supabase.from("tool_teams").select("tool_id, team_id").is("removed_at", null).limit(5000),
    supabase
      .from("tool_account_people")
      .select("account_id, employee_id")
      .is("removed_at", null)
      .limit(5000),
    supabase
      .from("tool_account_teams")
      .select("account_id, team_id")
      .is("removed_at", null)
      .limit(5000),
  ]);
  const teamsByAccount = new Map<string, string[]>();
  for (const r of accountTeams ?? []) {
    teamsByAccount.set(r.account_id as string, [
      ...(teamsByAccount.get(r.account_id as string) ?? []),
      r.team_id as string,
    ]);
  }
  const teamsByTool = new Map<string, string[]>();
  for (const r of toolTeams ?? []) {
    teamsByTool.set(r.tool_id as string, [
      ...(teamsByTool.get(r.tool_id as string) ?? []),
      r.team_id as string,
    ]);
  }
  const peopleByAccount = new Map<string, string[]>();
  for (const r of accountPeople ?? []) {
    peopleByAccount.set(r.account_id as string, [
      ...(peopleByAccount.get(r.account_id as string) ?? []),
      r.employee_id as string,
    ]);
  }
  const eventsByAccount = new Map<string, ToolAccountEvent[]>();
  for (const e of events ?? []) {
    const list = eventsByAccount.get(e.account_id as string) ?? [];
    list.push({
      id: e.id as number,
      employeeId: e.employee_id as string | null,
      kind: e.kind as ToolAccountEvent["kind"],
      oldValue: e.old_value as string,
      newValue: e.new_value as string,
      note: e.note as string,
      createdAt: e.created_at as string,
    });
    eventsByAccount.set(e.account_id as string, list);
  }
  const reveals90d: Record<string, number> = {};
  for (const r of reveals ?? [])
    reveals90d[r.tool_id as string] = (reveals90d[r.tool_id as string] ?? 0) + 1;

  // Plans, prices and notes are not readable with the person's session (migration 4000):
  // the server reads them only for the accounts this person may already see.
  const teamValue = setting?.value;
  const toolsTeamId = typeof teamValue === "string" ? teamValue : null;
  const keeper = isToolsKeeper(me, toolsTeamId);
  // The Manager keeps deciding access and seeing logins, like any keeper, but no
  // longer sees plan prices / spend (owner, 2026-11-26 audit).
  const seePrices = (keeper || hasCompanyView(me)) && me.accessLevel !== "MANAGER";
  const privateById = new Map<string, Record<string, unknown>>();
  const accountIds = (accounts ?? []).map((a) => a.id as string);
  if (seePrices && accountIds.length > 0) {
    const { data: rows, error } = await createServiceClient(me.id)
      .from("tool_accounts")
      .select(PRIVATE_ACCOUNT_COLUMNS)
      .in("id", accountIds);
    if (error) console.error("tools: could not read plans and prices", error.message);
    for (const r of rows ?? []) privateById.set(r.id as string, r);
  }

  const byTool = new Map<string, ToolAccount[]>();
  for (const a of accounts ?? []) {
    const list = byTool.get(a.tool_id as string) ?? [];
    const p = privateById.get(a.id as string);
    list.push({
      id: a.id as string,
      toolId: a.tool_id as string,
      label: a.label as string,
      loginUrl: a.login_url as string,
      authType: a.auth_type as string,
      plan: (p?.plan as string | undefined) ?? "",
      priceAmount: p?.price_amount == null ? null : Number(p.price_amount),
      pricePeriod: (p?.price_period as PricePeriod | undefined) ?? "free",
      renewalDate: (p?.renewal_date as string | null | undefined) ?? null,
      credits: (p?.credits as string | undefined) ?? "",
      managedBy: a.managed_by as string,
      notes: keeper ? ((p?.notes as string | undefined) ?? "") : "",
      hasLogin: a.has_login as boolean,
      subscription: a.subscription as ToolAccount["subscription"],
      subscriptionChangedAt: a.subscription_changed_at as string | null,
      events: (eventsByAccount.get(a.id as string) ?? []).slice(0, 50),
      peopleIds: peopleByAccount.get(a.id as string) ?? [],
      teamIds: teamsByAccount.get(a.id as string) ?? [],
    });
    byTool.set(a.tool_id as string, list);
  }

  return {
    tools: (tools ?? []).map((t) => ({
      id: t.id as string,
      teamId: t.team_id as string,
      name: t.name as string,
      website: t.website as string,
      notes: t.notes as string,
      status: t.status as Tool["status"],
      reason: t.reason as string,
      createdBy: t.created_by as string,
      // Main department first, then the others.
      teamIds: [
        t.team_id as string,
        ...(teamsByTool.get(t.id as string) ?? []).filter((id) => id !== t.team_id),
      ],
      accounts: byTool.get(t.id as string) ?? [],
    })),
    access: (access ?? []).map((a) => ({
      id: a.id as string,
      toolId: a.tool_id as string,
      employeeId: a.employee_id as string,
      status: a.status as ToolAccess["status"],
      reason: a.reason as string,
      requestedAt: a.requested_at as string,
      expiresAt: a.expires_at as string | null,
      decisionNote: a.decision_note as string,
    })),
    reveals90d,
    toolsTeamId,
    keeper,
    seePrices,
  };
}

/** Cost per month (yearly plans spread over 12 months, one-time and free count 0). */
export function monthlyCost(item: { priceAmount: number | null; pricePeriod: PricePeriod }) {
  if (!item.priceAmount) return 0;
  if (item.pricePeriod === "month") return item.priceAmount;
  if (item.pricePeriod === "year") return item.priceAmount / 12;
  return 0;
}

/** Access that is approved and has not run out. */
export function isLive(a: Pick<ToolAccess, "status" | "expiresAt">, now = Date.now()) {
  return a.status === "approved" && (!a.expiresAt || new Date(a.expiresAt).getTime() > now);
}

export type ArchivedItem = {
  kind: "tool" | "account";
  id: string;
  name: string;
  /** For an account: the tool it belongs to. */
  toolName: string;
  archivedAt: string;
};

/** The Archive section (keepers only — Row Level Security shows others nothing extra). */
export async function loadArchivedTools(): Promise<ArchivedItem[]> {
  const supabase = await createSessionClient();
  const [{ data: tools }, { data: accounts }] = await Promise.all([
    supabase
      .from("tools")
      .select("id, name, updated_at")
      .eq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase
      .from("tool_accounts")
      .select("id, label, updated_at, tool:tools!inner(name)")
      .eq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(2000),
  ]);
  return [
    ...(tools ?? []).map((t) => ({
      kind: "tool" as const,
      id: t.id as string,
      name: t.name as string,
      toolName: "",
      archivedAt: t.updated_at as string,
    })),
    ...(accounts ?? []).map((a) => ({
      kind: "account" as const,
      id: a.id as string,
      name: a.label as string,
      toolName: (a.tool as unknown as { name: string }).name,
      archivedAt: a.updated_at as string,
    })),
  ];
}
