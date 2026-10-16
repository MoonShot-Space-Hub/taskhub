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
};

/**
 * The signed-in employee, read through Row Level Security. Sends people who are not
 * signed in to /sign-in and people who are not (or no longer) on the team list to
 * /not-allowed. Cached for the duration of one request.
 */
export const getCurrentEmployee = cache(async (): Promise<CurrentEmployee> => {
  const supabase = await createSessionClient();
  // Checks the signed sign-in token (no extra trip to the sign-in server when possible).
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/sign-in");

  // The three lookups run at the same time.
  const [{ data: row }, extras, leads] = await Promise.all([
    supabase
      .from("employees")
      .select(
        "id, name, email, access_level, active, is_hidden, main_team_id, language, reports_to, must_change_password",
      )
      .eq("auth_user_id", userId)
      .eq("active", true)
      .maybeSingle<EmployeeRow>(),
    supabase
      .from("employee_teams")
      .select("team_id, employee:employees!inner(auth_user_id)")
      .eq("employee.auth_user_id", userId)
      .is("removed_at", null),
    supabase
      .from("team_leads")
      .select("team_id, employee:employees!inner(auth_user_id)")
      .eq("employee.auth_user_id", userId)
      .is("removed_at", null),
  ]);
  if (!row) redirect("/not-allowed");

  const extraIds = (extras.data ?? []).map((r) => r.team_id as string);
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
  };
});
