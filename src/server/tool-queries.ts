import "server-only";
import { createSessionClient } from "@/lib/supabase/server";

/** Tool reads through the signed-in person's session (Row Level Security decides). */

export type Tool = {
  id: string;
  teamId: string;
  name: string;
  website: string;
  plan: string;
  priceAmount: number | null;
  pricePeriod: "month" | "year" | "one_time" | "free";
  renewalDate: string | null;
  seats: number | null;
  ownerId: string | null;
  notes: string;
  hasLogin: boolean;
  status: "active" | "suggested" | "declined" | "archived";
  reason: string;
  createdBy: string;
};

export type ToolAccess = {
  id: string;
  toolId: string;
  employeeId: string;
  status: "pending" | "approved" | "declined" | "expired" | "revoked";
  reason: string;
  duration: "day" | "week" | "always" | null;
  requestedAt: string;
  expiresAt: string | null;
  decisionNote: string;
};

const TOOL_COLUMNS =
  "id, team_id, name, website, plan, price_amount, price_period, renewal_date, seats, owner_id, notes, has_login, status, reason, created_by";

export async function loadTools(): Promise<{
  tools: Tool[];
  access: ToolAccess[];
  reveals90d: Record<string, number>;
}> {
  const supabase = await createSessionClient();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [{ data: tools }, { data: access }, { data: reveals }] = await Promise.all([
    supabase.from("tools").select(TOOL_COLUMNS).neq("status", "archived").order("name"),
    supabase
      .from("tool_access")
      .select(
        "id, tool_id, employee_id, status, reason, duration, requested_at, expires_at, decision_note",
      )
      .gte("requested_at", since)
      .order("requested_at", { ascending: false })
      .limit(2000),
    supabase.from("tool_reveals").select("tool_id").gte("created_at", since).limit(10000),
  ]);
  const reveals90d: Record<string, number> = {};
  for (const r of reveals ?? [])
    reveals90d[r.tool_id as string] = (reveals90d[r.tool_id as string] ?? 0) + 1;
  return {
    tools: (tools ?? []).map((t) => ({
      id: t.id as string,
      teamId: t.team_id as string,
      name: t.name as string,
      website: t.website as string,
      plan: t.plan as string,
      priceAmount: t.price_amount === null ? null : Number(t.price_amount),
      pricePeriod: t.price_period as Tool["pricePeriod"],
      renewalDate: t.renewal_date as string | null,
      seats: t.seats as number | null,
      ownerId: t.owner_id as string | null,
      notes: t.notes as string,
      hasLogin: t.has_login as boolean,
      status: t.status as Tool["status"],
      reason: t.reason as string,
      createdBy: t.created_by as string,
    })),
    access: (access ?? []).map((a) => ({
      id: a.id as string,
      toolId: a.tool_id as string,
      employeeId: a.employee_id as string,
      status: a.status as ToolAccess["status"],
      reason: a.reason as string,
      duration: a.duration as ToolAccess["duration"],
      requestedAt: a.requested_at as string,
      expiresAt: a.expires_at as string | null,
      decisionNote: a.decision_note as string,
    })),
    reveals90d,
  };
}

/** Cost per month (yearly plans spread over 12 months, one-time and free count 0). */
export function monthlyCost(tool: Pick<Tool, "priceAmount" | "pricePeriod">) {
  if (!tool.priceAmount) return 0;
  if (tool.pricePeriod === "month") return tool.priceAmount;
  if (tool.pricePeriod === "year") return tool.priceAmount / 12;
  return 0;
}

/** Access that is approved and has not run out. */
export function isLive(a: Pick<ToolAccess, "status" | "expiresAt">, now = Date.now()) {
  return a.status === "approved" && (!a.expiresAt || new Date(a.expiresAt).getTime() > now);
}
