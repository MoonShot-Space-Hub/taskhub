import { BookOpen, Bot, ChevronRight, KeyRound, MessageCircle } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ApprovalsList } from "@/components/dashboard/approvals-list";
import { TeamRequests } from "@/components/dashboard/team-requests";
import { AnnouncementsLink } from "@/components/announcements/announcements-link";
import { BellLink } from "@/components/notifications/alerts-provider";
import { SearchButton } from "@/components/search/search-dialog";
import { NotesCard } from "@/components/notes/notes-list";
import { ProjectsCard } from "@/components/projects/projects-card";
import { RoutineCard } from "@/components/planner/routine-card";
import { TeamRoutine } from "@/components/planner/team-routine";
import { TodayCard } from "@/components/planner/today-card";
import { AskTeamButton } from "@/components/tasks/ask-team-button";
import { SwitchViewButton } from "@/components/admin/switch-view-button";
import { RoleSwitchButton } from "@/components/me/role-switch-button";
import { DashboardSummarySection } from "@/components/dashboard/dashboard-summary";
import { createSessionClient } from "@/lib/supabase/server";
import { PeopleLoad, Section, Tile, type PersonRow } from "@/components/dashboard/parts";
import { AddTaskButton, TaskItem } from "@/components/tasks/task-list";
import { DATE_LOCALE, isLocale } from "@/i18n/config";
import { IST_TIME_ZONE, addDays, istDate, istHour } from "@/lib/dates";
import {
  canDecideToolAccess,
  canSwitchAccount,
  effectiveLevel,
  isTopLevel,
} from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { byKey, countTasks, isOpen, needsAttention, type TaskRow } from "@/lib/tasks/model";
import { firstName } from "@/lib/utils";
import { istToIso } from "@/lib/when";
import { loadDirectory, type DirectoryPerson, type Team } from "@/server/directory";
import { loadMeetings } from "@/server/meetings";
import { loadMyLinks, loadMyNotes } from "@/server/notes";
import { aiConfigured } from "@/server/ai";
import { loadProjects, projectTeamChoices } from "@/server/projects";
import { loadMyReminders } from "@/server/reminders";
import { loadRoleGrants } from "@/server/role-grants";
import { loadMyRoutine, loadTeamRoutine } from "@/server/routine-queries";
import {
  loadPendingApprovals,
  loadPendingTeamRequests,
  loadVisibleTasks,
} from "@/server/task-queries";

/**
 * Home = the person's dashboard. Everyone sees their own day; HODs, admins, the
 * manager and the owners get extra sections. All numbers are counted from task rows
 * the database returned for this person (Row Level Security applies).
 */
export default async function HomePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("home");
  const d = await getTranslations("dash");
  const ta = await getTranslations("approvals");
  const locale = await getLocale();
  const supabase = await createSessionClient();
  const dayStart = istToIso(istDate(), "00:00");
  const dayEnd = istToIso(addDays(istDate(), 1), "00:00");
  const [
    tasks,
    { teams, people },
    approvals,
    requests,
    approver,
    routine,
    meetingsToday,
    reminders,
    routineRows,
    toolRequests,
    toolsTeam,
    notes,
    links,
    projectsData,
    myRoleGrants,
  ] = await Promise.all([
    loadVisibleTasks(),
    loadDirectory(),
    loadPendingApprovals(),
    loadPendingTeamRequests(),
    supabase.rpc("approver_for", { p_employee: me.id }),
    loadMyRoutine(me.id, me.teamIds),
    loadMeetings(dayStart, dayEnd),
    loadMyReminders(),
    // Routine report for HODs (their own people). Leaders' company-wide routine-by-team
    // report moved to DashboardSummarySection (owner, 2026-11-25) — it's part of the
    // same deferred, heavier company-wide section as the rest of their dashboard.
    loadDirectory().then(({ people: all }) => {
      const active = all.filter((p) => p.active && !p.isHidden);
      const lead = effectiveLevel(me) === "LEAD";
      return loadTeamRoutine(
        lead
          ? active.filter((p) =>
              me.leadTeamIds.some((id) => p.mainTeamId === id || p.extraTeamIds.includes(id)),
            )
          : [],
      );
    }),
    // Tool login requests waiting for an answer.
    supabase.from("tool_access").select("id, employee_id").eq("status", "pending"),
    supabase.from("app_settings").select("value").eq("key", "tools_team").maybeSingle(),
    loadMyNotes(),
    loadMyLinks(),
    // Projects card: the person's own team's projects (Version 1.4).
    projectTeamChoices(me).then((c) => loadProjects(me, c.defaultTeamId)),
    loadRoleGrants(me.id),
  ]);
  const approverId = (approver.data as string | null) ?? null;

  const today = istDate();
  const level = effectiveLevel(me);
  const mine = tasks.filter((x) => x.ownerId === me.id);
  const myCounts = countTasks(mine, today);
  const myToday = mine
    .filter((x) => isOpen(x) && x.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const visibleTeams = teams.filter((x) => !x.isHidden);
  const activePeople = people.filter((p) => p.active && !p.isHidden);
  const hodOf = (teamId: string) =>
    activePeople
      .filter((p) => p.leadTeamIds.includes(teamId))
      .map((p) => p.name)
      .join(", ");
  const myApprovals =
    me.accessLevel === "MANAGER" || isTopLevel(me)
      ? approvals
      : approvals.filter((a) => a.approverId === me.id);
  const isSenior = me.accessLevel === "MANAGER" || isTopLevel(me);
  const isManager = me.accessLevel === "MANAGER";
  const isManagementSimple = isManager || me.accessLevel === "FOUNDER";
  const isSuperAdmin = me.accessLevel === "SUPER_ADMIN";
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  const isHrAdmin = me.accessLevel === "ADMIN";
  // Routine and a long Projects list are not of use on a simple Home — the Employee,
  // HOD and HR Admin get only the 3 newest projects, same as the Manager (owner,
  // 2026-11-26: "remove routine... on top all the projects of the team only top 3
  // latest... for all employes and hod"; "for hr admin team same as employe").
  const simpleHome = isEmployeeOrHod || isHrAdmin;
  // The Super Admin and Management never own tasks themselves (owner, 2026-11-25) — so
  // their own Home skips the personal "my tasks" tiles and "My work today" list; they
  // still assign and manage everyone else's work exactly as before.
  const noOwnTasks = isSuperAdmin || isManagementSimple;
  const myRequests = requests.filter(
    (r) => isSenior || r.approverId === me.id || me.leadTeamIds.includes(r.teamId),
  );

  const hour = istHour();
  const greeting = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const dateText = new Intl.DateTimeFormat(isLocale(locale) ? DATE_LOCALE[locale] : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: IST_TIME_ZONE,
  }).format(new Date());

  const loadLabels = { open: d("open"), overdue: d("overdue"), doneWeek: d("doneWeek") };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";

  // Login requests waiting for me (AI Automation team, Manager, Admins, Super Admin).
  const toolsTeamId = typeof toolsTeam.data?.value === "string" ? toolsTeam.data.value : null;
  const toolRequestsForMe = canDecideToolAccess(me, toolsTeamId)
    ? (toolRequests.data ?? []).filter((r) => r.employee_id !== me.id).length
    : 0;
  // Super Admin / Manager / Admin (Founder) / HR Admin: company-wide dashboard
  // sections, loaded separately after this page (DashboardSummarySection) instead of
  // blocking this request — they're the heaviest queries on Home (owner, 2026-11-25).
  const showDashboardSummary =
    isManagementSimple ||
    me.accessLevel === "SUPER_ADMIN" ||
    me.accessLevel === "ADMIN" ||
    me.accessLevel === "SYSTEM";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex w-full items-start justify-between gap-3 lg:w-auto">
          <div>
            <h1 className="text-2xl font-bold lg:text-3xl">
              {t(greeting, { name: firstName(me.name) })}
            </h1>
            <p className="mt-1 text-muted">{t("today", { date: dateText })}</p>
          </div>
          <span className="flex shrink-0 gap-2 lg:hidden">
            <SearchButton compact />
            <AnnouncementsLink />
            <BellLink />
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* The Super Admin is the company's own account — it never assigns itself
              work or asks another team for help (owner, 2026-11-26). The Manager
              still assigns work, but no longer asks another team for help itself —
              that's for its own HODs to do (owner, 2026-11-26 follow-up). */}
          {!isSuperAdmin && (
            <AddTaskButton label={level === "MEMBER" ? d("addTask") : d("assignTask")} />
          )}
          {!isSuperAdmin && !isManager && <AskTeamButton label={d("askTeam")} />}
          {aiConfigured() && !isManager && (
            <Link
              href="/assistant"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold hover:bg-sunken"
            >
              <Bot className="size-5" aria-hidden />
              {d("askAssistant")}
            </Link>
          )}
          {approverId && (
            <Link
              href={`/messages/dm/${approverId}`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold hover:bg-sunken"
            >
              <MessageCircle className="size-5" aria-hidden />
              {d("messageLead", {
                name: firstName(people.find((p) => p.id === approverId)?.name ?? ""),
              })}
            </Link>
          )}
          {canSwitchAccount(me) && <SwitchViewButton />}
          {!me.actingSuperAdmin &&
            (myRoleGrants.length > 0 ||
              (me.homeAccessLevel !== null && me.homeAccessLevel !== me.accessLevel)) && (
              <RoleSwitchButton
                levels={[
                  ...new Set(
                    [me.accessLevel, me.homeAccessLevel, ...myRoleGrants].filter(
                      (level) => level !== null,
                    ),
                  ),
                ]}
                current={me.accessLevel}
              />
            )}
        </div>
      </header>

      {/* Everyone who owns tasks: my numbers */}
      {!noOwnTasks && (
        <ul className="grid grid-cols-3 gap-3">
          <li>
            <Tile
              label={t("dueToday")}
              value={myCounts.dueToday}
              href="/tasks?view=mine&show=open"
              tone={myCounts.dueToday ? "haldi" : undefined}
            />
          </li>
          <li>
            <Tile
              label={t("overdue")}
              value={myCounts.overdue}
              href="/tasks?view=mine&show=overdue"
              tone={myCounts.overdue ? "red" : undefined}
            />
          </li>
          <li>
            <Tile
              label={t("doneThisWeek")}
              value={myCounts.doneThisWeek}
              href="/tasks?view=mine&show=finished"
              tone={myCounts.doneThisWeek ? "green" : undefined}
            />
          </li>
        </ul>
      )}

      {/* The Manager no longer uses SOPs directly — its HODs keep creating and
          following them (owner, 2026-11-26 follow-up). */}
      {!isManager && (
        <Link
          href="/sops"
          className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken lg:hidden"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
            <BookOpen className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{d("sopsTitle")}</span>
            <span className="block text-sm text-muted">{d("sopsHint")}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
        </Link>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        {/* No personal Routine, Today (meetings/reminders) or My Notes card for the
            Manager — none of that is of use to a decision-maker's account (owner,
            2026-11-26 audit). Routine is dropped the same way for the Employee,
            HOD and HR Admin. */}
        {!isManager && !simpleHome && <RoutineCard items={routine} />}
        {!isManager && (
          <TodayCard
            meetings={meetingsToday}
            reminders={reminders.filter((r) => r.dueAt < dayEnd)}
            meId={me.id}
          />
        )}
        {!isManager && <NotesCard notes={notes} links={links} />}
        {projectsData.canSee && projectsData.projects.length > 0 && (
          <ProjectsCard projects={projectsData.projects} today={today} latestOnly={simpleHome} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        {!noOwnTasks && (
          <Section title={d("myWork")}>
            {myToday.length === 0 ? (
              <p className="px-4 py-4 text-muted">{d("myWorkEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2 p-3">
                {myToday.slice(0, 8).map((task) => (
                  <li key={task.id}>
                    <TaskItem task={task} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {toolRequestsForMe > 0 && (
          <Link
            href="/tools"
            className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border-2 border-haldi/60 bg-surface px-4 py-3 font-semibold hover:bg-sunken"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="size-5 text-haldi" aria-hidden />
              {d("toolRequests", { count: toolRequestsForMe })}
            </span>
            <span className="text-ink">{d("toolRequestsGo")}</span>
          </Link>
        )}

        {myRequests.length > 0 && (
          <Section title={d("teamRequests")}>
            <TeamRequests items={myRequests} />
          </Section>
        )}

        {/* The Manager no longer sees Approvals on Home either (owner, 2026-11-26
            follow-up: "remove approvals... for manager"). */}
        {!isManager && (myApprovals.length > 0 || level !== "MEMBER") && (
          <Section title={ta("title")}>
            <ApprovalsList items={myApprovals} />
          </Section>
        )}

        {level === "MEMBER" && (
          <MyTeamSnapshot me={me} tasks={tasks} teams={visibleTeams} hodOf={hodOf} today={today} />
        )}
      </div>

      {level === "LEAD" &&
        me.leadTeamIds.map((teamId) => {
          const team = teams.find((x) => x.id === teamId);
          if (!team) return null;
          const teamTasks = tasks.filter((x) => x.teamId === teamId);
          const members = activePeople.filter(
            (p) => p.mainTeamId === teamId || p.extraTeamIds.includes(teamId),
          );
          return (
            <div key={teamId} className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
              <Section title={`${d("teamProgress")} · ${team.name}`}>
                <PeopleLoad
                  rows={personRows(members, teamTasks, today, teams, false)}
                  labels={loadLabels}
                />
              </Section>
              <Section title={d("needsAttention")}>
                <AttentionList
                  tasks={needsAttention(teamTasks, today)}
                  empty={d("nothingUrgent")}
                />
              </Section>
              <Section title={`${d("teamRoutine")} · ${team.name}`}>
                <TeamRoutine
                  rows={routineRows.filter((r) => members.some((m) => m.id === r.personId))}
                  nameOf={nameOf}
                />
              </Section>
            </div>
          );
        })}

      {showDashboardSummary && (
        <DashboardSummarySection
          accessLevel={me.accessLevel}
          isManagementSimple={isManagementSimple}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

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

async function AttentionList({ tasks, empty }: { tasks: TaskRow[]; empty: string }) {
  if (tasks.length === 0) return <p className="px-4 py-4 text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2 p-3">
      {tasks.map((task) => (
        <li key={task.id}>
          <TaskItem task={task} />
        </li>
      ))}
    </ul>
  );
}

async function MyTeamSnapshot({
  me,
  tasks,
  teams,
  hodOf,
  today,
}: {
  me: { teamIds: readonly string[] };
  tasks: TaskRow[];
  teams: Team[];
  hodOf: (teamId: string) => string;
  today: string;
}) {
  const d = await getTranslations("dash");
  return (
    <Section title={d("myTeam")}>
      <ul className="divide-y divide-line">
        {me.teamIds.map((teamId) => {
          const team = teams.find((x) => x.id === teamId);
          if (!team) return null;
          const c = countTasks(
            tasks.filter((x) => x.teamId === teamId),
            today,
          );
          const hod = hodOf(teamId);
          return (
            <li
              key={teamId}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <span>
                <span className="block font-semibold">{team.name}</span>
                <span className="block text-sm text-muted">
                  {d("hod")}: {hod || d("noHod")}
                </span>
              </span>
              <a href={`/tasks?view=team&team=${team.slug}`} className="text-sm tabular-nums">
                {c.open} {d("open")}
                {c.overdue > 0 && (
                  <span className="font-bold text-red">
                    {" "}
                    · {c.overdue} {d("overdue")}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
