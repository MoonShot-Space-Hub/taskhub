import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccessLevel, Person } from "@/lib/permissions";

export type PersonFacts = Person & { name: string; mainTeamId: string };

/** Loads what permissions.ts needs about some people (service-role client). */
export async function loadPeopleFacts(
  db: SupabaseClient,
  ids: string[],
): Promise<Map<string, PersonFacts>> {
  const unique = [...new Set(ids)];
  const [employees, extras, leads] = await Promise.all([
    db
      .from("employees")
      .select("id, name, access_level, active, is_hidden, main_team_id")
      .in("id", unique),
    db
      .from("employee_teams")
      .select("employee_id, team_id")
      .in("employee_id", unique)
      .is("removed_at", null),
    db
      .from("team_leads")
      .select("employee_id, team_id")
      .in("employee_id", unique)
      .is("removed_at", null),
  ]);
  if (employees.error) throw new Error(employees.error.message);

  const extraRows = (extras.data ?? []) as { employee_id: string; team_id: string }[];
  const leadRows = (leads.data ?? []) as { employee_id: string; team_id: string }[];
  const map = new Map<string, PersonFacts>();
  for (const e of employees.data as {
    id: string;
    name: string;
    access_level: AccessLevel;
    active: boolean;
    is_hidden: boolean;
    main_team_id: string;
  }[]) {
    map.set(e.id, {
      id: e.id,
      name: e.name,
      accessLevel: e.access_level,
      active: e.active,
      isHidden: e.is_hidden,
      mainTeamId: e.main_team_id,
      teamIds: [
        e.main_team_id,
        ...extraRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
      ],
      leadTeamIds: leadRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
    });
  }
  return map;
}
