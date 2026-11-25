import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/supabase/server";
import type { AccessLevel, Person } from "@/lib/permissions";
import type { Locale } from "@/i18n/config";

export type CurrentEmployee = Person & {
  name: string;
  email: string;
  mainTeamId: string;
  language: Locale;
  reportsTo: string | null;
  mustChangePassword: boolean;
  /**
   * Set when a Super Admin is currently switched to view/act as this person
   * (owner, 2026-11-24): who the real signed-in person is. Everything else about
   * this object — access level, teams, tasks, what the UI shows — is this person's
   * own, so the app behaves exactly as if they were signed in themselves.
   */
  actingSuperAdmin: { id: string; name: string } | null;
  /**
   * The access level this person had before their first self-switch between
   * Super-Admin-granted roles (owner, 2026-11-25); null if they have never switched.
   * Lets the app offer a way back and show a small reminder banner.
   */
  homeAccessLevel: AccessLevel | null;
};

type EmployeeRow = {
  id: string;
  name: string;
  email: string;
  access_level: AccessLevel;
  active: boolean;
  is_hidden: boolean;
  main_team_id: string;
  language: Locale;
  reports_to: string | null;
  must_change_password: boolean;
  home_access_level: AccessLevel | null;
};

/**
 * The signed-in employee, read through Row Level Security. Sends people who are not
 * signed in to /sign-in and people who are not (or no longer) on the team list to
 * /not-allowed. Cached for the duration of one request.
 *
 * `current_employee_id()` (the one function every Row Level Security policy calls)
 * resolves to the person a Super Admin is switched to, once they have switched — so
 * this reads by that id rather than by the signed-in auth user directly, and every
 * read in the app then behaves as that person, automatically (owner, 2026-11-24).
 */
export const getCurrentEmployee = cache(async (): Promise<CurrentEmployee> => {
  const supabase = await createSessionClient();
  // Checks the signed sign-in token (no extra trip to the sign-in server when possible).
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect("/sign-in");

  const { data: effectiveId } = await supabase.rpc("current_employee_id");
  if (!effectiveId) redirect("/not-allowed");

  // The lookups run at the same time.
  const [{ data: row, error: rowError }, extras, leads, status] = await Promise.all([
    supabase
      .from("employees")
      .select(
        "id, name, email, access_level, active, is_hidden, main_team_id, language, reports_to, must_change_password, home_access_level",
      )
      .eq("id", effectiveId)
      .eq("active", true)
      .maybeSingle<EmployeeRow>(),
    supabase
      .from("employee_teams")
      .select("team_id")
      .eq("employee_id", effectiveId)
      .is("removed_at", null),
    supabase
      .from("team_leads")
      .select("team_id")
      .eq("employee_id", effectiveId)
      .is("removed_at", null),
    supabase.rpc("my_impersonation_status").maybeSingle<{
      real_id: string;
      real_name: string;
      acting_as_id: string | null;
      acting_as_name: string | null;
    }>(),
  ]);
  // Logged before the redirect: a real database error here (e.g. a column the deployed
  // code expects but a migration hasn't added yet) would otherwise look exactly like
  // "not on the team list" to every signed-in person, with no clue why in the UI.
  if (rowError)
    console.error("getCurrentEmployee: could not read employees row:", rowError.message);
  if (!row) redirect("/not-allowed");

  const extraIds = (extras.data ?? []).map((r) => r.team_id as string);
  const switched = status.data?.acting_as_id === effectiveId ? status.data : null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    accessLevel: row.access_level,
    active: row.active,
    isHidden: row.is_hidden,
    mainTeamId: row.main_team_id,
    teamIds: [row.main_team_id, ...extraIds.filter((id) => id !== row.main_team_id)],
    leadTeamIds: (leads.data ?? []).map((r) => r.team_id as string),
    language: row.language,
    reportsTo: row.reports_to,
    mustChangePassword: row.must_change_password,
    actingSuperAdmin: switched ? { id: switched.real_id, name: switched.real_name } : null,
    homeAccessLevel: row.home_access_level,
  };
});
