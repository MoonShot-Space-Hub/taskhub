import "server-only";
import type { PersonRow, TeamRow } from "@/components/dashboard/parts";
import { olderThanDays, istDate } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import type { CurrentEmployee } from "@/lib/session";
import { byKey, countTasks, isOpen, topRisksOf, type TaskRow } from "@/lib/tasks/model";
import { loadDirectory, type DirectoryPerson, type Team } from "./directory";
import { loadTeamRoutine, type PersonRoutine } from "./routine-queries";
import { loadVisibleTasks } from "./task-queries";

/**
 * Every task ever marked done, counted per team (not just the recent window
 * `loadVisibleTasks()` keeps) — for the Manager's "Done till now" column
 * (owner, 2026-11-27). Reads only the team_id column, so a long history stays cheap.
 */
async function doneTotalsByTeam(): Promise<Map<string, number>> {
  const supabase = await createSessionClient();
  const rows = await fetchAll<{ team_id: string }>((from, to) =>
    supabase.from("tasks").select("team_id").eq("status", "done").order("id").range(from, to),
  );
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.team_id, (totals.get(r.team_id) ?? 0) + 1);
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
  doneTotals?: Map<string, number>,
): TeamRow[] {
  const byTeam = byKey(tasks, (x) => x.teamId);
  return teams.map((team) => {
    const teamTasks = byTeam.get(team.id) ?? [];
    const c = countTasks(teamTasks, today);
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
      ...(doneTotals && {
        todo: teamTasks.filter((t) => t.status === "not_started").length,
        inProgress: teamTasks.filter((t) => t.status === "in_progress").length,
        doneTotal: doneTotals.get(team.id) ?? 0,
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
  const [tasks, { teams, people }, doneTotals] = await Promise.all([
    loadVisibleTasks(),
    loadDirectory(),
    isManager ? doneTotalsByTeam() : Promise.resolve(undefined),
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
    doneTotals,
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

  let ownerKpis: DashboardSummary["ownerKpis"] = null;
  let routineByTeam: DashboardSummary["routineByTeam"] = null;
  let topRiskTeams: DashboardSummary["topRiskTeams"] = null;
  if (isSuperAdmin) {
    const c = countTasks(tasks, today);
    ownerKpis = {
      doneThisWeek: c.doneThisWeek,
      doneLastWeek: c.doneLastWeek,
      onTimeThisWeek: c.onTimeThisWeek,
      onTimeLastWeek: c.onTimeLastWeek,
      overdue: c.overdue,
      blocked: c.blocked,
    };
    topRiskTeams = topRisksOf(allTeams);

    const routineRows = await loadTeamRoutine(activePeople);
    const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
    routineByTeam = visibleTeams.map((team) => {
      const rows = routineRows.filter(
        (r) => activePeople.find((p) => p.id === r.personId)?.mainTeamId === team.id,
      );
      return {
        personId: team.id,
        label: team.name,
        done: rows.reduce((n, r) => n + r.done, 0),
        total: rows.reduce((n, r) => n + r.total, 0),
        missedYesterday: rows
          .filter((r) => r.missedYesterday.length > 0)
          .map((r) => nameOf(r.personId)),
      };
    });
  }

  return { ownerKpis, peopleAccessGroups, allTeams, workload, routineByTeam, topRiskTeams };
}
