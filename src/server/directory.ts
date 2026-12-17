import "server-only";
import { canManagePeople, type AccessLevel } from "@/lib/permissions";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { profilePhotoUrl } from "@/lib/profile-photo";
import { createSessionClient } from "@/lib/supabase/server";

export type Team = { id: string; slug: string; name: string; isHidden: boolean; sortOrder: number };

export type DirectoryPerson = {
  id: string;
  employeeCode: string | null;
  name: string;
  /** Optional title shown next to the name (e.g. "Co-founder") — owner, 2026-11-27. */
  title: string;
  email: string;
  accessLevel: AccessLevel;
  mainTeamId: string;
  extraTeamIds: string[];
  leadTeamIds: string[];
  reportsTo: string | null;
  active: boolean;
  isHidden: boolean;
  signedUp: boolean;
  lastSeenAt: string | null;
  /** Profile photo address (changes with each new photo), or null for the icon. */
  photoUrl: string | null;
};

type EmployeeRow = {
  id: string;
  employee_code: string | null;
  name: string;
  title: string;
  email: string;
  access_level: AccessLevel;
  main_team_id: string;
  reports_to: string | null;
  active: boolean;
  is_hidden: boolean;
  auth_user_id: string | null;
  last_seen_at: string | null;
  photo_path: string | null;
  photo_updated_at: string | null;
};

/**
 * Teams and people as the signed-in person may see them (Row Level Security applies:
 * the hidden system account only shows up for founders, manager and admins).
 *
 * Deliberately **not** wrapped in React's `cache()` (PR-09, 2026-12-03 — the same fix
 * already applied to `getCurrentEmployee()`): this result varies by who is asking (the
 * hidden system account shows or not), and on a Cloudflare Workers isolate serving more
 * than one request at once, `cache()`'s memoization isn't reliably scoped to just the
 * one request — a result computed for one person could be reused for a different
 * person's request on the same isolate. No live reproduction of this specific function
 * leaking was achieved (tested with real concurrent requests against both a local and
 * a real remote Cloudflare Workers preview, 1,600+ requests, zero leaks observed — most
 * likely because a `wrangler dev` session is itself isolated differently from real
 * deployed traffic), but the code shape is identical to the one function already
 * confirmed to leak in production (see `src/lib/session.ts`), so the same defensive fix
 * is applied here on that basis rather than waiting for a reproduction that may require
 * an actual deployment to obtain.
 */
export const loadDirectory = loadDirectoryOnce;

async function loadDirectoryOnce(): Promise<{ teams: Team[]; people: DirectoryPerson[] }> {
  const supabase = await createSessionClient();
  const [teams, employees, extras, leads] = await Promise.all([
    supabase.from("teams").select("id, slug, name, is_hidden, sort_order").order("sort_order"),
    supabase
      .from("employees")
      .select(
        "id, employee_code, name, title, email, access_level, main_team_id, reports_to, active, is_hidden, auth_user_id, last_seen_at, photo_path, photo_updated_at",
      )
      .order("name"),
    supabase.from("employee_teams").select("employee_id, team_id").is("removed_at", null),
    supabase.from("team_leads").select("employee_id, team_id").is("removed_at", null),
  ]);

  const extraRows = (extras.data ?? []) as { employee_id: string; team_id: string }[];
  const leadRows = (leads.data ?? []) as { employee_id: string; team_id: string }[];

  return {
    teams: (
      (teams.data ?? []) as {
        id: string;
        slug: string;
        name: string;
        is_hidden: boolean;
        sort_order: number;
      }[]
    ).map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      isHidden: t.is_hidden,
      sortOrder: t.sort_order,
    })),
    people: ((employees.data ?? []) as EmployeeRow[]).map((e) => ({
      id: e.id,
      employeeCode: e.employee_code,
      name: e.name,
      title: e.title,
      email: e.email,
      accessLevel: e.access_level,
      mainTeamId: e.main_team_id,
      extraTeamIds: extraRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
      leadTeamIds: leadRows.filter((r) => r.employee_id === e.id).map((r) => r.team_id),
      reportsTo: e.reports_to,
      active: e.active,
      isHidden: e.is_hidden,
      signedUp: e.auth_user_id !== null,
      lastSeenAt: e.last_seen_at,
      photoUrl: profilePhotoUrl(e.id, e.photo_path, e.photo_updated_at),
    })),
  };
}

/**
 * HR notes about each person, for Admin → People only. Signed-in people cannot read
 * `employees.notes` with their own session (migration 4000), so the server reads them
 * after checking the person may manage people.
 */
export async function loadPeopleNotes(actor: {
  id: string;
  accessLevel: AccessLevel;
  active: boolean;
}): Promise<Record<string, string>> {
  if (!canManagePeople(actor)) return {};
  const db = createServiceClient(actor.id);
  const rows = await fetchAll<{ id: string; notes: string }>((from, to) =>
    db.from("employees").select("id, notes").order("id").range(from, to),
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.notes]));
}

/**
 * The phone number of the other person in my one-to-one chat, for its Call button
 * (owner, 2026-12-17). Read by the server only (`employees.phone` stays closed to
 * signed-in sessions); null when none is saved. Ten digits get +91, like WhatsApp
 * alerts (src/lib/wati.ts).
 */
export async function loadPhoneOf(
  actor: { id: string; active: boolean },
  employeeId: string,
): Promise<string | null> {
  if (!actor.active || employeeId === actor.id) return null;
  const { data } = await createServiceClient(actor.id)
    .from("employees")
    .select("phone, active")
    .eq("id", employeeId)
    .maybeSingle<{ phone: string | null; active: boolean }>();
  const digits = (data?.active && data.phone ? data.phone : "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.length === 10 ? `+91${digits}` : `+${digits}`;
}

/**
 * Each person's WhatsApp number, for Admin → People only (and for sending WhatsApp
 * alerts, read separately in src/server/notify.ts). Same restricted-column shape as
 * `employees.notes` — a signed-in session can never read `employees.phone` itself.
 */
export async function loadPeoplePhones(actor: {
  id: string;
  accessLevel: AccessLevel;
  active: boolean;
}): Promise<Record<string, string>> {
  if (!canManagePeople(actor)) return {};
  const db = createServiceClient(actor.id);
  const rows = await fetchAll<{ id: string; phone: string }>((from, to) =>
    db.from("employees").select("id, phone").order("id").range(from, to),
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.phone]));
}
