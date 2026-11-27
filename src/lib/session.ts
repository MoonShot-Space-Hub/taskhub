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

type EmployeeLookup =
  | { status: "signed_out" }
  | { status: "not_allowed" }
  | { status: "ok"; employee: CurrentEmployee };

/**
 * The actual lookup, cached for the duration of one request — but it only ever
 * returns a value, never throws via `redirect()` (owner, 2026-11-27: Cloudflare
 * reported "This promise was created by a request that has since ended" under
 * concurrent traffic). `redirect()` works by throwing, and a throw stored in
 * React's per-request cache is a rejected promise; on Cloudflare Workers, where one
 * isolate can be mid-flight on more than one request at once, that rejection could
 * apparently be read from a different request than the one that created it, right
 * as the first request's own I/O context was torn down — exactly what Cloudflare's
 * `handle_cross_request_promise_resolution` safety check caught and refused to
 * settle, surfacing as an intermittent 500. Vercel's Node runtime never showed
 * this. Keeping this inner function throw-free removes the only plausible source
 * of a rejected promise here, while the real fix — `getCurrentEmployee()` below —
 * still only redirects, fresh, in the request actually asking for it.
 */
const lookupCurrentEmployee = cache(async (): Promise<EmployeeLookup> => {
  const supabase = await createSessionClient();
  // Checks the signed sign-in token (no extra trip to the sign-in server when possible).
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { status: "signed_out" };

  const { data: effectiveId } = await supabase.rpc("current_employee_id");
  if (!effectiveId) return { status: "not_allowed" };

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
  // Logged before returning "not allowed": a real database error here (e.g. a column
  // the deployed code expects but a migration hasn't added yet) would otherwise look
  // exactly like "not on the team list" to every signed-in person, with no clue why
  // in the UI.
  if (rowError)
    console.error("getCurrentEmployee: could not read employees row:", rowError.message);
  if (!row) return { status: "not_allowed" };

  const extraIds = (extras.data ?? []).map((r) => r.team_id as string);
  const switched = status.data?.acting_as_id === effectiveId ? status.data : null;
  return {
    status: "ok",
    employee: {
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
    },
  };
});

/**
 * The signed-in employee, read through Row Level Security. Sends people who are not
 * signed in to /sign-in and people who are not (or no longer) on the team list to
 * /not-allowed. The expensive part (the lookup above) is cached for one request;
 * the redirect itself always throws fresh, in whichever request actually needs it.
 *
 * `current_employee_id()` (the one function every Row Level Security policy calls)
 * resolves to the person a Super Admin is switched to, once they have switched — so
 * this reads by that id rather than by the signed-in auth user directly, and every
 * read in the app then behaves as that person, automatically (owner, 2026-11-24).
 */
export async function getCurrentEmployee(): Promise<CurrentEmployee> {
  const result = await lookupCurrentEmployee();
  if (result.status === "signed_out") redirect("/sign-in");
  if (result.status === "not_allowed") redirect("/not-allowed");
  return result.employee;
}
