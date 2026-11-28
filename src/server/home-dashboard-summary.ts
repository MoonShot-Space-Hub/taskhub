import "server-only";
import type { PersonRow, TeamRow } from "@/components/dashboard/parts";
import { olderThanDays, istDate } from "@/lib/dates";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createSessionClient } from "@/lib/supabase/server";
import type { CurrentEmployee } from "@/lib/session";
import { byKey, countTasks, isOpen, type TaskRow } from "@/lib/tasks/model";
import { loadDirectory, type DirectoryPerson, type Team } from "./directory";
import type { PersonRoutine } from "./routine-queries";
import { loadVisibleTasks } from "./task-queries";

/**
 * Every task ever marked done, counted per team (not just the recent window
 * `loadVisibleTasks()` keeps) — for the Manager's "Done" column. Counts ordinary tasks
 * and a project's main tasks (`project_tasks`), never a project's sub tasks
 * (`tasks.project_task_id` set) — a sub task is one person's granular daily work under
 * a main task, and counting those the same as a main task made a project-heavy team's
 * number (AI Automation) far larger than a team that doesn't use Projects at all
 * (owner, 2026-11-28: "show total project of ai automation team only main task not
 * sub task"). Reads only the columns needed to group and count, so a long history
 * stays cheap.
 */
async function doneTotalsByTeam(): Promise<Map<string, number>> {
  const supabase = await createSessionClient();
  const [taskRows, projectTaskRows] = await Promise.all([
    fetchAll<{ team_id: string }>((from, to) =>
      supabase
        .from("tasks")
        .select("team_id")
        .eq("status", "done")
        .is("project_task_id", null)
        .order("id")
        .range(from, to),
    ),
    fetchAll<{ project: { team_id: string | null } | null }>(
      (from, to) =>
        supabase
          .from("project_tasks")
          .select("project:projects(team_id)")
          .eq("status", "done")
          .is("archived_at", null)
          .order("id")
          .range(from, to) as unknown as PromiseLike<{
          data: { project: { team_id: string | null } | null }[] | null;
          error: { message: string } | null;
        }>,
    ),
  ]);
  const totals = new Map<string, number>();
  for (const r of taskRows) totals.set(r.team_id, (totals.get(r.team_id) ?? 0) + 1);
  for (const r of projectTaskRows) {
    const teamId = r.project?.team_id;
    if (teamId) totals.set(teamId, (totals.get(teamId) ?? 0) + 1);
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
