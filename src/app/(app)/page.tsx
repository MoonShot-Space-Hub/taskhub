import { BookOpen, ChevronRight, KeyRound, MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { cookies } from "next/headers";
import { ThemeToggle } from "@/components/theme-toggle";
import { THEME_COOKIE } from "@/lib/theme";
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
import { TodayCard } from "@/components/planner/today-card";
import { MyStatsCard } from "@/components/stats/my-stats-card";
import { TeamStatsCard } from "@/components/stats/team-stats-card";
import { SwitchViewButton } from "@/components/admin/switch-view-button";
import { RoleSwitchButton } from "@/components/me/role-switch-button";
import { DashboardSummarySection } from "@/components/dashboard/dashboard-summary";
import { createSessionClient } from "@/lib/supabase/server";
import { Section, Tile } from "@/components/dashboard/parts";
import { AddTaskButton } from "@/components/tasks/task-list";
import { DATE_LOCALE, isLocale } from "@/i18n/config";
import { IST_TIME_ZONE, addDays, istDate, istHour } from "@/lib/dates";
import {
  canDecideToolAccess,
  canSwitchAccount,
  effectiveLevel,
  isTopLevel,
} from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { countTasks } from "@/lib/tasks/model";
import { firstName } from "@/lib/utils";
import { istToIso } from "@/lib/when";
import { loadDirectory } from "@/server/directory";
import { loadMeetings } from "@/server/meetings";
import { loadMyLinks, loadMyNotes } from "@/server/notes";
import { loadProjects, projectTeamChoices } from "@/server/projects";
import { loadMyReminders } from "@/server/reminders";
import { loadRoleGrants } from "@/server/role-grants";
import { loadMyRoutine } from "@/server/routine-queries";
import {
  loadMyStats,
  loadTeamStats,
  teamsWithStatsTemplates,
  type MyStatsRange,
} from "@/server/stats";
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
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("home");
  const d = await getTranslations("dash");
  const ta = await getTranslations("approvals");
  const locale = await getLocale();
  const supabase = await createSessionClient();
  const dayStart = istToIso(istDate(), "00:00");
  const dayEnd = istToIso(addDays(istDate(), 1), "00:00");

  // Role flags computed up front (from `me` alone) so the queries below can skip
  // whatever this role's Home never renders — Cloudflare's free-plan CPU budget is
  // tight, and this page used to fetch all of these unconditionally even though most
  // are only ever shown to one or two roles (owner, 2026-11-27: Cloudflare going down
  // under real sign-ins led to re-checking every query this page makes, not just the
  // redirect bug already fixed in Version 2.71).
  const isManager = me.accessLevel === "MANAGER";
  const isManagementSimple = isManager || me.accessLevel === "FOUNDER";
  const isSuperAdmin = me.accessLevel === "SUPER_ADMIN";
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  const isHrAdmin = me.accessLevel === "ADMIN";
  const simpleHome = isEmployeeOrHod || isHrAdmin;
  const noOwnTasks = isSuperAdmin || isManagementSimple;
  // RoutineCard/NotesCard render only for the Founder; TodayCard only for the Member
  // and the Founder (see the render conditions further down) — everyone else never
  // sees these, so skip fetching them at all for those roles.
  const showRoutineOrNotes = !isManager && !simpleHome && !isSuperAdmin;
  const showToday = !isManager && effectiveLevel(me) !== "LEAD" && !isHrAdmin && !isSuperAdmin;
  const statsRangeParam = Array.isArray(params.stats) ? params.stats[0] : params.stats;
  const statsRange: MyStatsRange =
    statsRangeParam === "week" || statsRangeParam === "month" ? statsRangeParam : "today";
  const isHod = me.leadTeamIds.length > 0;
  // Team Stats also shows for the Super Admin — company-wide viewer, same reach
  // `canSeeTeamStats` already grants — with a picker over every real team instead of
  // just an HOD's own led team(s) (owner, 2026-12-10: "add it to Super Admin's home
  // too"). "My Stats" stays HOD/Employee-only: it's the account's own submission
  // history, and the Super Admin account isn't on any team's roster to begin with.
  // Management (the Manager and the Admins) see every team's stats too — only the days
  // each team's HOD has approved (owner, 2026-12-12: "before going live Sagar must
  // approve... make it live for management"). Full width, like the Super Admin's.
  const showTeamStats = isHod || isSuperAdmin || isManagementSimple;
  const allTeamsStats = isSuperAdmin || isManagementSimple;
  const teamRangeParam = Array.isArray(params.teamRange) ? params.teamRange[0] : params.teamRange;
  const teamStatsRange: MyStatsRange =
    teamRangeParam === "week" ||
    teamRangeParam === "month" ||
    teamRangeParam === "custom" ||
    teamRangeParam === "event"
      ? teamRangeParam
      : "today";
  const teamFromParam = Array.isArray(params.teamFrom) ? params.teamFrom[0] : params.teamFrom;
  const teamToParam = Array.isArray(params.teamTo) ? params.teamTo[0] : params.teamTo;
  const teamTemplateParam = Array.isArray(params.teamTemplate)
    ? params.teamTemplate[0]
    : params.teamTemplate;
  const teamPersonParam = Array.isArray(params.teamPerson)
    ? params.teamPerson[0]
    : params.teamPerson;
  const teamParam = Array.isArray(params.team) ? params.team[0] : params.team;

  const [
    tasks,
    { teams, people },
    approvals,
    requests,
    approver,
    routine,
    meetingsToday,
    reminders,
    toolRequests,
    toolsTeam,
    notes,
    links,
    projectsData,
    myRoleGrants,
    myStats,
  ] = await Promise.all([
    // The "my tasks" tiles never show for noOwnTasks roles (Super Admin, Manager,
    // Founder) and `tasks` isn't used for anything else on this page.
    noOwnTasks ? Promise.resolve([]) : loadVisibleTasks(),
    loadDirectory(),
    loadPendingApprovals(),
    loadPendingTeamRequests(),
    supabase.rpc("approver_for", { p_employee: me.id }),
    showRoutineOrNotes ? loadMyRoutine(me.id, me.teamIds) : Promise.resolve([]),
    showToday ? loadMeetings(dayStart, dayEnd) : Promise.resolve([]),
    showToday ? loadMyReminders() : Promise.resolve([]),
    // Tool login requests waiting for an answer.
    supabase.from("tool_access").select("id, employee_id").eq("status", "pending"),
    supabase.from("app_settings").select("value").eq("key", "tools_team").maybeSingle(),
    showRoutineOrNotes ? loadMyNotes() : Promise.resolve([]),
    showRoutineOrNotes ? loadMyLinks() : Promise.resolve([]),
    // Projects card: the person's own team's projects (Version 1.4).
    projectTeamChoices(me).then((c) => loadProjects(me, c.defaultTeamId)),
    loadRoleGrants(me.id),
    // My Stats (Home): only Employee/HOD submit their own stats — nobody else's Home
    // ever renders it.
    isEmployeeOrHod ? loadMyStats(me, statsRange) : Promise.resolve([]),
  ]);
  const approverId = (approver.data as string | null) ?? null;

  const today = istDate();
  const level = effectiveLevel(me);
  const mine = tasks.filter((x) => x.ownerId === me.id);
  const myCounts = countTasks(mine, today);

  const myApprovals =
    me.accessLevel === "MANAGER" || isTopLevel(me)
      ? approvals
      : approvals.filter((a) => a.approverId === me.id);
  const isSenior = me.accessLevel === "MANAGER" || isTopLevel(me);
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

  const myStatsTeams = myStats.map((s) => ({
    ...s,
    teamName: teams.find((tm) => tm.id === s.teamId)?.name ?? "—",
  }));

  // Team Stats (HOD Home, and the Super Admin's own admin-portal view of any team):
  // a second, separate read after the page's main batch above (same "heaviest
  // sections load after the page" pattern as DashboardSummarySection) — it needs the
  // active roster, which only the directory call just above has. An HOD only ever
  // picks among their own led team(s); the Super Admin picks among every real team
  // (same "no Management row" exclusion as the all-teams dashboard table, since it's
  // the owners' own team, not a department doing real work).
  const teamStatsTeamIds = allTeamsStats
    ? teams
        .filter((tm) => !tm.isHidden && tm.slug !== "management")
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((tm) => tm.id)
    : me.leadTeamIds;
  // The dropdown itself always lists teams alphabetically, but the Super Admin's
  // default pick prefers one that already has a reporting template set up — most
  // teams don't yet, and landing on an arbitrary, alphabetically-first one with
  // nothing configured made the card look broken (owner, 2026-12-10, from a
  // screenshot: "dont... make defalut as sales team" — i.e. default to a team that
  // actually has something to show, not whichever sorts first).
  const configuredTeamIds = allTeamsStats
    ? await teamsWithStatsTemplates(teamStatsTeamIds)
    : new Set(teamStatsTeamIds);
  // Management and the Super Admin start on Sales (owner, 2026-12-12: "for the
  // management and super admin, the sales should be by default"); an HOD starts on
  // their own team.
  const salesTeamId = allTeamsStats
    ? teams.find((tm) => tm.slug === "sales" && teamStatsTeamIds.includes(tm.id))?.id
    : undefined;
  const defaultTeamStatsTeamId =
    salesTeamId ??
    teamStatsTeamIds.find((id) => configuredTeamIds.has(id)) ??
    teamStatsTeamIds[0] ??
    null;
  const teamStatsTeamId =
    teamParam && teamStatsTeamIds.includes(teamParam) ? teamParam : defaultTeamStatsTeamId;
  const rosterIds = teamStatsTeamId
    ? people
        .filter(
          (p) =>
            p.active &&
            !p.isHidden &&
            (p.mainTeamId === teamStatsTeamId || p.extraTeamIds.includes(teamStatsTeamId)),
        )
        .map((p) => p.id)
    : [];
  const teamStatsPersonId =
    teamPersonParam && rosterIds.includes(teamPersonParam) ? teamPersonParam : null;
  const teamStatsRaw =
    showTeamStats && teamStatsTeamId
      ? await loadTeamStats(
          me,
          teamStatsTeamId,
          { range: teamStatsRange, from: teamFromParam, to: teamToParam },
          rosterIds,
          teamStatsPersonId,
          teamTemplateParam ?? null,
        )
      : null;
  const teamStatsData = teamStatsRaw
    ? {
        ...teamStatsRaw,
        employees: teamStatsRaw.employees.map((e) => ({
          ...e,
          name: people.find((p) => p.id === e.employeeId)?.name ?? "—",
        })),
      }
    : null;
  const teamStatsChoices = teamStatsTeamIds.map((id) => ({
    id,
    name: teams.find((tm) => tm.id === id)?.name ?? "—",
  }));
  const teamStatsRoster = rosterIds.map((id) => ({
    id,
    name: people.find((p) => p.id === id)?.name ?? "—",
  }));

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
    <div className="flex flex-col gap-4">
      <PageHeader
        page="home"
        title={t(greeting, { name: firstName(me.name) })}
        subtitle={t("today", { date: dateText })}
        actions={
          <>
            <ThemeToggle
              initial={(await cookies()).get(THEME_COOKIE)?.value === "dark" ? "dark" : "light"}
            />
            <span className="flex shrink-0 gap-2 lg:hidden">
              <SearchButton compact />
              <AnnouncementsLink />
              <BellLink />
            </span>
            {/* The Super Admin is the company's own account — it never assigns itself
              work or asks another team for help (owner, 2026-11-26). The Manager
              still assigns work, but no longer asks another team for help itself —
              that's for its own HODs to do (owner, 2026-11-26 follow-up). */}
            {!isSuperAdmin && (
              <AddTaskButton label={level === "MEMBER" ? d("addTask") : d("assignTask")} />
            )}
            {/* "Ask assistant" is off everywhere for now, not just hidden behind
              aiConfigured() — owner, 2026-11-26, twice: "drop ask assitant from
              everywhere there is no ai api so fix this", then "you didnt remove
              ask assistant from everywhere". Ask another team and the general
              "Message lead" button are gone from Home for everyone too now — use
              Messages instead (owner, 2026-11-26 follow-up: "don't keep any message
              thing on the home page. Let them message from their message section.
              Simple for everyone"). The HOD keeps one fixed way to reach the
              Manager, since that's who their approver already resolves to. */}
            {level === "LEAD" && approverId && (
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
          </>
        }
      />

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

      {/* SOPs is back for the Manager too (owner, 2026-11-26: "let sop and traning
          session be there for manager level people" — a correction to an earlier
          follow-up that had dropped it). */}
      <Link
        href="/sops"
        className="glass flex min-h-16 items-center gap-4 rounded-2xl border border-line p-4 shadow-xs hover:bg-sunken lg:hidden"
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {/* No personal Routine, Today (meetings/reminders) or My Notes card for the
            Manager — none of that is of use to a decision-maker's account (owner,
            2026-11-26 audit). Routine is dropped the same way for the Employee,
            HOD and HR Admin. Today stays for the Employee only now — HOD and HR
            Admin lose it too (owner, same audit: "today, my notes... there is
            nothing need" for HOD; "doesn't need of today" for HR Admin). My Notes
            is gone for all three (Employee, HOD, HR Admin); Founder keeps all
            three. Super Admin loses all three too — the account "will not [be]
            used by anyone" day to day, so Home is admin-only for it now (owner,
            2026-11-26 follow-up). */}
        {showRoutineOrNotes && <RoutineCard items={routine} />}
        {showToday && (
          <TodayCard
            meetings={meetingsToday}
            reminders={reminders.filter((r) => r.dueAt < dayEnd)}
            meId={me.id}
          />
        )}
        {showRoutineOrNotes && <NotesCard notes={notes} links={links} />}
        {projectsData.canSee && projectsData.projects.length > 0 && (
          <ProjectsCard projects={projectsData.projects} today={today} latestOnly={simpleHome} />
        )}
      </div>

      {/* My Stats and Team Stats: one full-width row each, opened with a tap
          (owner, 2026-12-12: "my stats complete row and team stats complete row"). */}
      {isEmployeeOrHod && <MyStatsCard teams={myStatsTeams} range={statsRange} />}
      {showTeamStats && teamStatsTeamId && (
        <TeamStatsCard
          data={teamStatsData}
          range={teamStatsRange}
          from={teamFromParam}
          to={teamToParam}
          personId={teamStatsPersonId}
          teamId={teamStatsTeamId}
          teamChoices={teamStatsChoices}
          roster={teamStatsRoster}
          // Open on Home straight away — Sales for Management / Super Admin, the HOD's
          // own department for an HOD (owner, 2026-12-12).
          defaultOpen
        />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {toolRequestsForMe > 0 && (
          <Link
            href="/tools"
            className="glass flex min-h-16 items-center justify-between gap-3 rounded-2xl border-2 border-haldi/60 px-4 py-3 font-semibold hover:bg-sunken"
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
            follow-up: "remove approvals... for manager"); neither do HOD, HR
            Admin or Super Admin now (owner, 2026-11-26 audit: "approval
            waiting... there is nothing need" / "doesn't need of ... approval";
            "approval waiting, remove that" for Super Admin). */}
        {!isManager &&
          level !== "LEAD" &&
          !isHrAdmin &&
          !isSuperAdmin &&
          (myApprovals.length > 0 || level !== "MEMBER") && (
            <Section title={ta("title")}>
              <ApprovalsList items={myApprovals} />
            </Section>
          )}
      </div>

      {showDashboardSummary && (
        <DashboardSummarySection
          accessLevel={me.accessLevel}
          isManagementSimple={isManagementSimple}
        />
      )}
    </div>
  );
}
