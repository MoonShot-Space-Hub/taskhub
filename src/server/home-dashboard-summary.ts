import "server-only";
import type { PersonRow, TeamRow } from "@/components/dashboard/parts";
import { olderThanDays, istDate } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import type { CurrentEmployee } from "@/lib/session";
import { byKey, countTasks, isOpen, type TaskRow } from "@/lib/tasks/model";
import type { ProjectStatus } from "@/server/projects";
import { loadDirectory, type DirectoryPerson, type Team } from "./directory";
import type { PersonRoutine } from "./routine-queries";
import { loadVisibleTasks } from "./task-queries";

export type ProjectTotals = {
  total: number;
  todo: number;
  inProgress: number;
  done: number;
  overdue: number;
};

/**
 * The Manager's "Total / To do / In progress / Done / Overdue" columns, counted per
 * team from the projects themselves — not from tasks of any kind — to match what the
 * Projects tab itself already shows (owner, 2026-11-30, pointing at AI & Automation's
 * own Projects list: "there is total 16 projects and from that 8 are done... can
 * refer that thing for manager level dashboard"; and, right after, "add one more
 * column of total"). A project counts once toward "total" and, by its own status,
 * once more toward exactly one of: "not_started" → todo, "done" → done, anything else
 * live (in progress/blocked/on hold) → in progress; "cancelled" doesn't add to any of
 * those three, but still counts toward "total". "Overdue" is a separate, overlapping
 * flag — any live project whose end date has passed — same idea as a task's own
 * "late" check. A team with no projects at all simply shows 0 everywhere. Archived
 * projects are excluded throughout, same as the Projects page.
 */
async function projectTotalsByTeam(): Promise<Map<string, ProjectTotals>> {
  const supabase = await createSessionClient();
  const today = istDate();
  const rows = await fetchAll<{
    team_id: string | null;
    status: ProjectStatus;
    end_date: string | null;
  }>((from, to) =>
    supabase
      .from("projects")
      .select("team_id, status, end_date")
      .is("archived_at", null)
      .order("id")
      .range(from, to),
  );
  const totals = new Map<string, ProjectTotals>();
  for (const r of rows) {
    if (!r.team_id) continue;
    const t = totals.get(r.team_id) ?? { total: 0, todo: 0, inProgress: 0, done: 0, overdue: 0 };
    t.total++;
    if (r.status === "not_started") t.todo++;
    else if (r.status === "done") t.done++;
    else if (r.status !== "cancelled") t.inProgress++;
    if (r.status !== "done" && r.status !== "cancelled" && r.end_date && r.end_date < today) {
      t.overdue++;
    }
    totals.set(r.team_id, t);
  }
  return totals;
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
  projectTotals?: Map<string, ProjectTotals>,
): TeamRow[] {
  const byTeam = byKey(tasks, (x) => x.teamId);
  return teams.map((team) => {
    const teamTasks = byTeam.get(team.id) ?? [];
    const c = countTasks(teamTasks, today);
    const p = projectTotals?.get(team.id);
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
      ...(projectTotals && {
        total: p?.total ?? 0,
        todo: p?.todo ?? 0,
        inProgress: p?.inProgress ?? 0,
        doneTotal: p?.done ?? 0,
        overdue: p?.overdue ?? 0,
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
    isManager ? projectTotalsByTeam() : Promise.resolve(undefined),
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
