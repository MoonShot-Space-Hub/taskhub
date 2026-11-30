import "server-only";
import type { PersonRow, ProjectSummary, TeamRow } from "@/components/dashboard/parts";
import { olderThanDays, istDate } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import type { CurrentEmployee } from "@/lib/session";
import { byKey, countTasks, isOpen, type TaskRow } from "@/lib/tasks/model";
import type { ProjectStatus } from "@/server/projects";
import { loadDirectory, type DirectoryPerson, type Team } from "./directory";
import type { PersonRoutine } from "./routine-queries";
import { loadVisibleTasks } from "./task-queries";

/**
 * The projects behind the Manager's "Total / To do / In progress / Done / Overdue"
 * columns, grouped per team — not tasks of any kind — to match what the Projects tab
 * itself already shows (owner, 2026-11-30, pointing at AI & Automation's own Projects
 * list: "there is total 16 projects and from that 8 are done... can refer that thing
 * for manager level dashboard"; then "add one more column of total"; then, pointing at
 * these very numbers, "what all things are there... same formula goes for the every
 * team" — tapping a number opens a list naming the matching projects, built in
 * `teamRows()` below from this same list, so the count and the list behind it can
 * never drift apart). A project counts toward "total" regardless of status, and
 * toward exactly one of: "not_started" → todo, "done" → done, anything else live (in
 * progress/blocked/on hold) → in progress (`cancelled` counts toward none of those
 * three). `overdue` is a separate, overlapping flag — any live project whose end date
 * has passed — same idea as a task's own "late" check. Archived projects are excluded
 * throughout, same as the Projects page.
 */
async function projectsByTeam(): Promise<Map<string, ProjectSummary[]>> {
  const supabase = await createSessionClient();
  const today = istDate();
  const rows = await fetchAll<{
    id: string;
    team_id: string | null;
    name: string;
    status: ProjectStatus;
    end_date: string | null;
  }>((from, to) =>
    supabase
      .from("projects")
      .select("id, team_id, name, status, end_date")
      .is("archived_at", null)
      .order("id")
      .range(from, to),
  );
  const byTeam = new Map<string, ProjectSummary[]>();
  for (const r of rows) {
    if (!r.team_id) continue;
    const list = byTeam.get(r.team_id) ?? [];
    list.push({
      id: r.id,
      name: r.name,
      status: r.status,
      overdue:
        r.status !== "done" &&
        r.status !== "cancelled" &&
        Boolean(r.end_date) &&
        r.end_date! < today,
    });
    byTeam.set(r.team_id, list);
  }
  return byTeam;
}

/**
 * Home's heaviest sections (Super Admin / Manager / Admin "company-wide" dashboard):
 * company KPIs, all-teams table, workload, people-access and routine-by-team. Loaded
 * in their own request, after the page itself, so Home's first render stays light —
 * these sections run a second, separate set of company-wide queries (owner, 2026-11-25).
 */
export type DashboardSummary = {
  ownerKpis: {
    doneThisWeek: number;
    doneLastWeek: number;
    onTimeThisWeek: number | null;
    onTimeLastWeek: number | null;
    overdue: number;
    blocked: number;
  } | null;
  peopleAccessGroups:
    | {
        label: "neverSignedIn" | "inactive" | "noTasks" | "overloaded";
        count: number;
        names: string;
      }[]
    | null;
  allTeams: TeamRow[] | null;
  workload: PersonRow[] | null;
  routineByTeam: (PersonRoutine & { label: string })[] | null;
  // Team-level only (owner, 2026-11-26: management never sees an individual task's
  // due date on Home) — the teams with the most overdue + blocked work, not a list of
  // tasks.
  topRiskTeams: TeamRow[] | null;
};

function personRows(
  people: DirectoryPerson[],
  tasks: TaskRow[],
  today: string,
  teams: Team[],
  withTeam: boolean,
): PersonRow[] {
  const byOwner = byKey(tasks, (x) => x.ownerId);
  return people
    .map((p) => {
      const c = countTasks(byOwner.get(p.id) ?? [], today);
      return {
        id: p.id,
        name: p.name,
        sub: withTeam ? (teams.find((x) => x.id === p.mainTeamId)?.name ?? "") : "",
        open: c.open,
        overdue: c.overdue,
        doneWeek: c.doneThisWeek,
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name));
}

function teamRows(
  teams: Team[],
  tasks: TaskRow[],
  today: string,
  hodOf: (teamId: string) => string,
  projectsByTeam?: Map<string, ProjectSummary[]>,
): TeamRow[] {
  const byTeam = byKey(tasks, (x) => x.teamId);
  return teams.map((team) => {
    const teamTasks = byTeam.get(team.id) ?? [];
    const c = countTasks(teamTasks, today);
    const projects = projectsByTeam?.get(team.id) ?? [];
    return {
      id: team.id,
      slug: team.slug,
      name: team.name,
      hod: hodOf(team.id),
      open: c.open,
      overdue: c.overdue,
      blocked: c.blocked,
      doneWeek: c.doneThisWeek,
      onTime: c.onTimeThisWeek,
      // Overdue is overridden below too — the Manager's own "Overdue" means late
      // projects, not late tasks (every other role's table keeps the task-based one
      // from `c.overdue` above).
      ...(projectsByTeam && {
        total: projects.length,
        todo: projects.filter((p) => p.status === "not_started").length,
        inProgress: projects.filter(
          (p) => p.status !== "not_started" && p.status !== "done" && p.status !== "cancelled",
        ).length,
        doneTotal: projects.filter((p) => p.status === "done").length,
        overdue: projects.filter((p) => p.overdue).length,
        projects,
      }),
    };
  });
}

/** null = this person has none of these sections (not Admin/HR Admin/Manager/Admin(Founder)/Super Admin). */
export async function loadDashboardSummary(me: CurrentEmployee): Promise<DashboardSummary | null> {
  const isManager = me.accessLevel === "MANAGER";
  const isManagementSimple = isManager || me.accessLevel === "FOUNDER";
  const isSuperAdmin = me.accessLevel === "SUPER_ADMIN";
  const isAdminOrSystem = me.accessLevel === "ADMIN" || me.accessLevel === "SYSTEM";
  if (!isManagementSimple && !isSuperAdmin && !isAdminOrSystem) return null;

  const today = istDate();
  const [tasks, { teams, people }, projectTotals] = await Promise.all([
    loadVisibleTasks(),
    loadDirectory(),
    isManager ? projectsByTeam() : Promise.resolve(undefined),
  ]);
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const activePeople = people.filter((p) => p.active && !p.isHidden);
  const hodOf = (teamId: string) =>
    activePeople
      .filter((p) => p.leadTeamIds.includes(teamId))
      .map((p) => p.name)
      .join(", ");

  // "Management" is the owners' own team, not a department doing real work — it never
  // belongs in the "All teams" workload table (owner, 2026-11-27).
  const allTeams = teamRows(
    visibleTeams.filter((x) => x.slug !== "management"),
    tasks,
    today,
    hodOf,
    projectTotals,
  );

  const workload =
    isManagementSimple || isSuperAdmin
      ? personRows(activePeople, tasks, today, teams, true)
          .filter((r) => r.open > 0 || r.doneWeek > 0)
          .slice(0, 15)
      : null;

  let peopleAccessGroups: DashboardSummary["peopleAccessGroups"] = null;
  if (isAdminOrSystem) {
    const openBy = byKey(
      tasks.filter((x) => isOpen(x)),
      (x) => x.ownerId,
    );
    const groups = [
      { label: "neverSignedIn" as const, list: activePeople.filter((p) => !p.lastSeenAt) },
      {
        label: "inactive" as const,
        list: activePeople.filter((p) => p.lastSeenAt && olderThanDays(p.lastSeenAt, 3)),
      },
      { label: "noTasks" as const, list: activePeople.filter((p) => !openBy.has(p.id)) },
      {
        label: "overloaded" as const,
        list: activePeople.filter((p) => (openBy.get(p.id)?.length ?? 0) >= 10),
      },
    ];
    peopleAccessGroups = groups.map((g) => ({
      label: g.label,
      count: g.list.length,
      names: g.list.map((p) => p.name).join(", "),
    }));
  }

  // Super Admin's Home shows only "All teams" now (owner, 2026-11-26: "top risk,
  // work by person, routing today by team, remove that. Keep only all teams" —
  // Version 2.55) — `dashboard-summary.tsx` never reads ownerKpis/routineByTeam/
  // topRiskTeams, so they're not computed either. That used to mean fetching every
  // active person's routine and re-counting company-wide tasks for nothing — the
  // single heaviest thing this page did, and likely why Cloudflare's free-plan CPU
  // limit hit the Super Admin account specifically (owner, 2026-11-28).
  const ownerKpis: DashboardSummary["ownerKpis"] = null;
  const routineByTeam: DashboardSummary["routineByTeam"] = null;
  const topRiskTeams: DashboardSummary["topRiskTeams"] = null;

  return { ownerKpis, peopleAccessGroups, allTeams, workload, routineByTeam, topRiskTeams };
}
