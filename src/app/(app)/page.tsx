import {
  BarChart3,
  BookOpen,
  Bot,
  ChevronRight,
  HelpCircle,
  KanbanSquare,
  KeyRound,
  MessageCircle,
} from "lucide-react";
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
import { createSessionClient } from "@/lib/supabase/server";
import {
  PeopleLoad,
  Section,
  TeamTable,
  Tile,
  type PersonRow,
  type TeamRow,
} from "@/components/dashboard/parts";
import { AddTaskButton, TaskItem } from "@/components/tasks/task-list";
import { DATE_LOCALE, isLocale } from "@/i18n/config";
import { IST_TIME_ZONE, addDays, istDate, istHour, olderThanDays } from "@/lib/dates";
import { canDecideToolAccess, effectiveLevel, isTopLevel } from "@/lib/permissions";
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
import { loadMyRoutine, loadTeamRoutine, type PersonRoutine } from "@/server/routine-queries";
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
  ] = await Promise.all([
    loadVisibleTasks(),
    loadDirectory(),
    loadPendingApprovals(),
    loadPendingTeamRequests(),
    supabase.rpc("approver_for", { p_employee: me.id }),
    loadMyRoutine(me.id, me.teamIds),
    loadMeetings(dayStart, dayEnd),
    loadMyReminders(),
    // Routine report for HODs (their people) and leaders (everyone), at the same time.
    loadDirectory().then(({ people: all }) => {
      const active = all.filter((p) => p.active && !p.isHidden);
      const lead = effectiveLevel(me) === "LEAD";
      const senior = me.accessLevel === "MANAGER" || isTopLevel(me);
      return loadTeamRoutine(
        lead
          ? active.filter((p) =>
              me.leadTeamIds.some((id) => p.mainTeamId === id || p.extraTeamIds.includes(id)),
            )
          : senior
            ? active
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

  const teamLabels = {
    team: d("allTeams"),
    hod: d("hod"),
    open: d("open"),
    overdue: d("overdue"),
    blocked: d("blocked"),
    doneWeek: d("doneWeek"),
    onTime: d("onTime"),
    noHod: d("noHod"),
  };
  const loadLabels = { open: d("open"), overdue: d("overdue"), doneWeek: d("doneWeek") };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";

  // Routine reports: HODs see their people; the manager and owners see every team.
  const isLeader = isSenior;

  // Login requests waiting for me (AI Automation team, Manager, Admins, Super Admin).
  const toolsTeamId = typeof toolsTeam.data?.value === "string" ? toolsTeam.data.value : null;
  const toolRequestsForMe = canDecideToolAccess(me, toolsTeamId)
    ? (toolRequests.data ?? []).filter((r) => r.employee_id !== me.id).length
    : 0;
  const routineByTeam: (PersonRoutine & { label: string })[] = isLeader
    ? visibleTeams.map((team) => {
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
      })
    : [];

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
          <AddTaskButton label={level === "MEMBER" ? d("addTask") : d("assignTask")} />
          <AskTeamButton label={d("askTeam")} />
          {aiConfigured() && (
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
        </div>
      </header>

      {/* Everyone: my numbers */}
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

      <Link
        href="/guide"
        className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken lg:hidden"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
          <HelpCircle className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{d("guideTitle")}</span>
          <span className="block text-sm text-muted">{d("guideHint")}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>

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

      <Link
        href="/analytics"
        className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken lg:hidden"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
          <BarChart3 className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{d("analyticsTitle")}</span>
          <span className="block text-sm text-muted">{d("analyticsHint")}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>

      <Link
        href="/trackers"
        className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken lg:hidden"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
          <KanbanSquare className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{d("trackersTitle")}</span>
          <span className="block text-sm text-muted">{d("trackersHint")}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <RoutineCard items={routine} />
        <TodayCard
          meetings={meetingsToday}
          reminders={reminders.filter((r) => r.dueAt < dayEnd)}
          meId={me.id}
        />
        <NotesCard notes={notes} links={links} />
        {projectsData.canSee && projectsData.projects.length > 0 && (
          <ProjectsCard projects={projectsData.projects} today={today} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <Section title={d("myWork")}>
          {myToday.length === 0 ? (
            <p className="px-4 py-4 text-muted">{d("myWorkEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-2 p-3">
              {myToday.slice(0, 8).map((task) => (
                <li key={task.id}>
                  <TaskItem task={task} showOwner={false} />
                </li>
              ))}
            </ul>
          )}
        </Section>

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

        {(myApprovals.length > 0 || level !== "MEMBER") && (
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

      {(me.accessLevel === "ADMIN" || me.accessLevel === "SYSTEM") && (
        <>
          <PeopleAccess people={activePeople} tasks={tasks} />
          <Section title={d("allTeams")}>
            <TeamTable rows={teamRows(visibleTeams, tasks, today, hodOf)} labels={teamLabels} />
          </Section>
        </>
      )}

      {isTopLevel(me) && <OwnerKpis tasks={tasks} today={today} />}

      {isSenior && (
        <>
          <Section title={d("allTeams")}>
            <TeamTable rows={teamRows(visibleTeams, tasks, today, hodOf)} labels={teamLabels} />
          </Section>
          <Section title={d("routineByTeam")}>
            <TeamRoutine rows={routineByTeam} nameOf={nameOf} />
          </Section>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <Section title={isTopLevel(me) ? d("topRisks") : d("needsAttention")}>
              <AttentionList tasks={needsAttention(tasks, today, 10)} empty={d("nothingUrgent")} />
            </Section>
            <Section title={d("workload")}>
              <PeopleLoad
                rows={personRows(activePeople, tasks, today, teams, true)
                  .filter((r) => r.open > 0 || r.doneWeek > 0)
                  .slice(0, 15)}
                labels={loadLabels}
              />
            </Section>
          </div>
        </>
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

function teamRows(
  teams: Team[],
  tasks: TaskRow[],
  today: string,
  hodOf: (teamId: string) => string,
): TeamRow[] {
  const byTeam = byKey(tasks, (x) => x.teamId);
  return teams.map((team) => {
    const c = countTasks(byTeam.get(team.id) ?? [], today);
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
    };
  });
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

async function PeopleAccess({ people, tasks }: { people: DirectoryPerson[]; tasks: TaskRow[] }) {
  const d = await getTranslations("dash");
  const openBy = byKey(
    tasks.filter((x) => isOpen(x)),
    (x) => x.ownerId,
  );
  const groups = [
    { label: d("neverSignedIn"), list: people.filter((p) => !p.lastSeenAt) },
    {
      label: d("inactive"),
      list: people.filter((p) => p.lastSeenAt && olderThanDays(p.lastSeenAt, 3)),
    },
    { label: d("noTasks"), list: people.filter((p) => !openBy.has(p.id)) },
    { label: d("overloaded"), list: people.filter((p) => (openBy.get(p.id)?.length ?? 0) >= 10) },
  ];

  return (
    <Section
      title={d("peopleAccess")}
      action={
        <a href="/admin/people" className="text-sm font-semibold text-ink underline">
          {d("seeAll")}
        </a>
      }
    >
      <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((g) => (
          <div key={g.label} className="bg-surface px-4 py-3">
            <p className="text-sm text-muted">{g.label}</p>
            <p className="text-2xl font-bold tabular-nums">{g.list.length}</p>
            <p className="mt-1 line-clamp-3 text-sm">{g.list.map((p) => p.name).join(", ")}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

async function OwnerKpis({ tasks, today }: { tasks: TaskRow[]; today: string }) {
  const d = await getTranslations("dash");
  const t = await getTranslations("home");
  const c = countTasks(tasks, today);
  const pct = (n: number | null) => (n === null ? "—" : `${n}%`);
  return (
    <Section title={d("thisWeek")}>
      <ul className="grid grid-cols-2 gap-3 p-3 lg:grid-cols-4">
        <li>
          <Tile
            label={t("doneThisWeek")}
            value={c.doneThisWeek}
            sub={d("lastWeek", { value: c.doneLastWeek })}
            href="/tasks?view=all&show=finished"
            tone="green"
          />
        </li>
        <li>
          <Tile
            label={d("onTime")}
            value={pct(c.onTimeThisWeek)}
            sub={d("lastWeek", { value: pct(c.onTimeLastWeek) })}
            href="/tasks?view=all&show=finished"
          />
        </li>
        <li>
          <Tile
            label={d("overdueNow")}
            value={c.overdue}
            href="/tasks?view=all&show=overdue"
            tone={c.overdue ? "red" : undefined}
          />
        </li>
        <li>
          <Tile
            label={d("blocked")}
            value={c.blocked}
            href="/tasks?view=all&show=blocked"
            tone={c.blocked ? "haldi" : undefined}
          />
        </li>
      </ul>
    </Section>
  );
}
