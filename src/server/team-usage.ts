import "server-only";
import { isSuperAdmin } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";

/**
 * Team usage (Version 2.16, Super Admin only): per person — last sign-in, last active,
 * installed app, phone / computer alerts on. Read with the server key after the
 * Super Admin check (sign-in times live in Supabase Auth).
 */

/** The installed app was opened (sent at most once a day per device). */
export async function noteAppOpened(actor: CurrentEmployee) {
  const db = createServiceClient(actor.id);
  const now = new Date().toISOString();
  await db.from("employees").update({ app_last_opened_at: now }).eq("id", actor.id);
  await db
    .from("employees")
    .update({ app_installed_at: now })
    .eq("id", actor.id)
    .is("app_installed_at", null);
}

export type UsageRow = {
  id: string;
  name: string;
  email: string;
  teamId: string;
  accessLevel: string;
  lastSignInAt: string | null;
  lastSeenAt: string | null;
  appInstalledAt: string | null;
  appLastOpenedAt: string | null;
  alertDevices: number;
};

export async function loadTeamUsage(me: CurrentEmployee): Promise<UsageRow[] | null> {
  if (!isSuperAdmin(me)) return null;
  const db = createServiceClient(me.id);
  type Emp = {
    id: string;
    name: string;
    email: string;
    main_team_id: string;
    access_level: string;
    auth_user_id: string | null;
    last_seen_at: string | null;
    app_installed_at: string | null;
    app_last_opened_at: string | null;
  };
  const [people, devices] = await Promise.all([
    fetchAll<Emp>((from, to) =>
      db
        .from("employees")
        .select(
          "id, name, email, main_team_id, access_level, auth_user_id, last_seen_at, app_installed_at, app_last_opened_at",
        )
        .eq("active", true)
        .eq("is_hidden", false)
        .order("name")
        .range(from, to),
    ),
    fetchAll<{ employee_id: string }>((from, to) =>
      db.from("push_subscriptions").select("employee_id").order("employee_id").range(from, to),
    ),
  ]);

  // Last sign-in from Supabase Auth (pages of 1,000 accounts).
  const signIn = new Map<string, string | null>();
  for (let page = 1; page < 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("Team usage: could not read sign-ins:", error.message);
      break;
    }
    for (const u of data.users) signIn.set(u.id, u.last_sign_in_at ?? null);
    if (data.users.length < 1000) break;
  }
  const deviceCount = new Map<string, number>();
  for (const d of devices)
    deviceCount.set(d.employee_id, (deviceCount.get(d.employee_id) ?? 0) + 1);

  return people.map((p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    teamId: p.main_team_id,
    accessLevel: p.access_level,
    lastSignInAt: p.auth_user_id ? (signIn.get(p.auth_user_id) ?? null) : null,
    lastSeenAt: p.last_seen_at,
    appInstalledAt: p.app_installed_at,
    appLastOpenedAt: p.app_last_opened_at,
    alertDevices: deviceCount.get(p.id) ?? 0,
  }));
}
