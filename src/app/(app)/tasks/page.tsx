import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LabelsProvider } from "@/components/tasks/labels-context";
import { SavedViews } from "@/components/tasks/saved-views";
import { BoardRangeSelect } from "@/components/tasks/board-range-select";
import { ShowFilterSelect } from "@/components/tasks/show-filter-select";
import { ViewFilterSelect } from "@/components/tasks/view-filter-select";
import { ManagerTeamBreakdown } from "@/components/tasks/manager-team-breakdown";
import { ProjectTaskCard } from "@/components/tasks/project-task-card";
import { TaskBoard } from "@/components/tasks/task-board";
import { AddTaskButton, TaskGroups } from "@/components/tasks/task-list";
import { TaskTable } from "@/components/tasks/task-table";
import { istDate } from "@/lib/dates";
import { effectiveLevel, hasCompanyView } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import {
  SHOW_FILTERS,
  givenSummary,
  groupTasks,
  isGivenBy,
  isOpen,
  isOverdue,
  matchesShow,
  type ShowFilter,
} from "@/lib/tasks/model";
import {
  BOARD_RANGES,
  LAYOUTS,
  boardProjectTasks,
  boardTasks,
  cleanViewQuery,
  inBoardRange,
} from "@/lib/tasks/views";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
import { loadMyProjectTasks } from "@/server/projects";
import {
  loadLabels,
  loadSavedViews,
  loadTaskLabelIds,
  loadVisibleTasks,
} from "@/server/task-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tasks"))("title") };
}

type View = "mine" | "given" | "team" | "all";

/**
 * Tasks: one dropdown for For me / Given / My team / All (by access), one for
 * Open / Overdue / Blocked / Finished, team filter, saved views · shown as a
 * grouped list, a Board or a Table (`layout`). Everything is in the address, so
 * dashboard tiles can link straight to a filtered list
 * (e.g. /tasks?view=all&show=overdue&team=…).
 */
export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("taskList");
  const tt = await getTranslations("tasks");
  const tp = await getTranslations("pageHeader");
  // Project tasks on the Board are Employee/HOD only (owner, 2026-12-02): "i want
  // there general task and project task also on board so i can have track of what
  // im doing". Skip the extra read for everyone else.
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  const [allTasks, { teams, people }, labels, labelIds, savedViews, myProjectTasks] =
    await Promise.all([
      loadVisibleTasks(),
      loadDirectory(),
      loadLabels(),
      loadTaskLabelIds(),
      loadSavedViews(),
      isEmployeeOrHod ? loadMyProjectTasks(me.id) : Promise.resolve([]),
    ]);
  const tasks = allTasks.map((task) => ({ ...task, labelIds: labelIds.get(task.id) ?? [] }));
  const today = istDate();

  const companyView = hasCompanyView(me);
  const isLead = effectiveLevel(me) === "LEAD";
  const isManager = me.accessLevel === "MANAGER";
  const views: View[] = ["mine", "given", "team", ...(companyView ? (["all"] as View[]) : [])];
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === "string" && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : fallback;

  // The Manager owns no tasks itself, so "For me" is never useful — default to
  // "All" instead (owner, 2026-11-27).
  const view = pick(params.view, views, isManager ? "all" : "mine");
  const show = pick(params.show, SHOW_FILTERS, "open");
  // Board is the default for everyone except the Manager, whose "list" layout is
  // really the department breakdown below, not a plain list — removing it would
  // remove that screen (owner, 2026-12-01/02: "remove list from all other access
  // level and make board default for all... dont touch manger level acces").
  const defaultLayout = isManager ? "list" : "board";
  const layout = pick(params.layout, LAYOUTS, defaultLayout);
  const teamSlug = typeof params.team === "string" ? params.team : "";
  const team = teams.find((x) => x.slug === teamSlug);
  const personId = typeof params.person === "string" ? params.person : "";
  const person = people.find((p) => p.id === personId);
  const labelId = typeof params.label === "string" ? params.label : "";
  const label = labels.find((l) => l.id === labelId);
  const range = pick(params.range, BOARD_RANGES, "all");

  const myTeams = isLead ? [...new Set([...me.leadTeamIds, ...me.teamIds])] : me.teamIds;
  let list = tasks.filter((task) => {
    if (person) return task.ownerId === person.id;
    // "For me" = work I must do; "I gave" = work I gave to others, so I can follow it.
    if (view === "mine") return task.ownerId === me.id;
    if (view === "given") return isGivenBy(task, me.id);
    if (view === "team") return myTeams.includes(task.teamId);
    return true;
  });
  if (team) list = list.filter((task) => task.teamId === team.id);
  if (label) list = list.filter((task) => task.labelIds.includes(label.id));
  // The Today/Week/Month filter is Board-only, Employee/HOD only (same scope as the
  // project tasks it's shown with).
  const useRange = layout === "board" && isEmployeeOrHod && range !== "all";
  if (useRange) list = list.filter((task) => inBoardRange(task.dueDate, range, today));
  const givenCounts = view === "given" && !person ? givenSummary(list, today) : null;
  // The board's "Open" also shows what was finished this week, so Done is not empty.
  const onBoard = layout === "board" && show === "open" ? boardTasks(list, today) : null;
  // The Manager's department breakdown needs every status (not just "open"), so it
  // reads from before the show-filter below drops done-today tasks.
  const preShowList = list;
  const overdueCount = preShowList.filter((task) => isOverdue(task, today)).length;
  list = list.filter((task) => matchesShow(task, show as ShowFilter, today));

  // My own project tasks, merged onto the board (Employee/HOD, "For me" view only —
  // a project task we loaded is always ours, so it would make no sense under
  // Given/My team/All, and we never loaded anyone else's).
  const showProjectBoard =
    isEmployeeOrHod && layout === "board" && view === "mine" && !person && !label;
  const myProjectList = showProjectBoard
    ? myProjectTasks.filter((pt) => !useRange || inBoardRange(pt.dueDate, range, today))
    : [];
  const onBoardProjects = showProjectBoard ? boardProjectTasks(myProjectList, today) : [];

  const queryWith = (changes: Record<string, string>) => {
    const next = new URLSearchParams({
      view,
      show,
      ...(team ? { team: team.slug } : {}),
      ...(person ? { person: person.id } : {}),
      ...(label ? { label: label.id } : {}),
      ...(layout !== defaultLayout ? { layout } : {}),
      ...(range !== "all" ? { range } : {}),
      ...changes,
    });
    for (const [k, v] of [...next.entries()]) if (!v) next.delete(k);
    return next.toString();
  };
  const href = (changes: Record<string, string>) => `/tasks?${queryWith(changes)}`;

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
      active ? "border-ink bg-ink text-ink-foreground" : "border-line bg-surface hover:bg-sunken",
    );

  return (
    <LabelsProvider labels={labels}>
      <PageHeader
        page="tasks"
        title={tt("title")}
        subtitle={tp("tasks")}
        className="mb-4"
        // Live numbers for whichever view/team is picked (before the Open/Overdue
        // filter box narrows the list) — the Option B banner (owner, 2026-12-12).
        stats={[
          { label: t("shows.open"), value: preShowList.filter(isOpen).length },
          {
            label: t("shows.overdue"),
            value: overdueCount,
            alert: overdueCount > 0,
          },
        ]}
        actions={
          <>
            {/* The Manager has no need of the view switcher — its "List" is a fixed
                department breakdown, never something to switch away from (owner,
                2026-12-02: "hide it for manager level access"). Import is gone for
                everyone now (owner, 2026-12-02: "remove... import... for employe and
                hod" — and, for HR Admin/Admin/Super Admin too, same message); the
                page itself stays reachable at /tasks/import directly. */}
            {!isManager && (
              <ListCalendarSwitch current={layout} query={queryWith({ layout: "" })} />
            )}
            <div className="hidden lg:block">
              <AddTaskButton label={t("add")} />
            </div>
          </>
        }
      />

      {person && (
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <span className="font-semibold">{t("personFilter", { name: person.name })}</span>
          <Link href={href({ person: "" })} className="text-ink underline">
            {t("clearPerson")}
          </Link>
        </p>
      )}

      {/* The Manager doesn't need either filter box — no "For me"/"Given" to pick
          between, and it just wants everything open across all teams (owner,
          2026-11-27: "keep same as employe[e]... remove the filte[r] both the
          box no needed for the manager level people"). */}
      {!isManager && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {!person && (
            <ViewFilterSelect
              current={view}
              options={views.map((v) => ({
                value: v,
                label: t(`views.${v}`),
                href: href({ view: v, team: v === "all" ? (team?.slug ?? "") : "" }),
              }))}
            />
          )}
          <ShowFilterSelect
            current={show as ShowFilter}
            options={SHOW_FILTERS.map((s) => ({ value: s, href: href({ show: s }) }))}
          />
          {isEmployeeOrHod && layout === "board" && (
            <BoardRangeSelect
              current={range}
              options={BOARD_RANGES.map((r) => ({
                value: r,
                href: href({ range: r === "all" ? "" : r }),
              }))}
            />
          )}
        </div>
      )}

      {(view === "all" || view === "team") && !person && (
        <div className="-mx-4 mb-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
          {/* Every team already has its own chip below, so the Manager doesn't
              need a separate "All" option too (owner, 2026-12-01: "remove all
              team option from the manger level access beacuse already all team
              name his mention there"). Every other role keeps it. */}
          {!isManager && (
            <Link href={href({ team: "" })} className={chip(!team)}>
              {t("allTeams")}
            </Link>
          )}
          {teams
            .filter(
              (x) =>
                !x.isHidden &&
                (view === "all" || myTeams.includes(x.id)) &&
                // "Management" is the owners' own team, not a department the
                // Manager assigns real work to — leave it out of this chip row
                // (owner, 2026-11-27), same as it's already left out of the
                // department breakdown below and the Home "All teams" table.
                !(isManager && x.slug === "management"),
            )
            .map((x) => (
              <Link key={x.id} href={href({ team: x.slug })} className={chip(team?.id === x.id)}>
                {x.name}
              </Link>
            ))}
        </div>
      )}

      {/* The label filter chips (Any label / each label) are gone from here —
          owner, 2026-11-26: "remove this from all". Labels are still assignable
          on a task itself; this only drops the filter row on the list. */}
      <div className="-mx-4 mb-3 no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        <SavedViews views={savedViews} currentQuery={cleanViewQuery(queryWith({}))} />
      </div>

      {givenCounts && (
        <section aria-label={t("given.summary")} className="mb-4">
          <p className="mb-2 text-sm text-muted">{t("given.hint")}</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                ["open", givenCounts.open, "text-ink"],
                ["overdue", givenCounts.overdue, givenCounts.overdue ? "text-red" : "text-muted"],
                ["blocked", givenCounts.blocked, givenCounts.blocked ? "text-red" : "text-muted"],
                ["finished", givenCounts.done, givenCounts.done ? "text-green" : "text-muted"],
              ] as const
            ).map(([key, value, tone]) => (
              <li key={key}>
                <Link
                  href={href({ show: key })}
                  aria-current={show === key ? "true" : undefined}
                  className={cn(
                    "flex min-h-16 flex-col justify-center rounded-2xl border bg-surface px-4 py-2 hover:bg-sunken",
                    show === key ? "border-ink" : "border-line",
                  )}
                >
                  <span className={cn("text-2xl font-bold tabular-nums", tone)}>{value}</span>
                  <span className="text-sm text-muted">{t(`given.${key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === "team" && !isLead && !companyView && (
        <p className="mb-3 text-sm text-muted">{t("readOnly")}</p>
      )}

      {layout === "board" ? (
        <>
          {/* Phones get a plain list instead of the Board (owner, 2026-12-17: "for mobile
              view remove the kanban board, make like a simple task view so that it's
              easier to access"); computers and tablets keep the Board. */}
          <div className="hidden md:block">
            <TaskBoard
              tasks={onBoard ?? list}
              today={today}
              showOwner={!isManager}
              projectTasks={onBoardProjects}
            />
          </div>
          <div className="flex flex-col gap-8 md:hidden">
            <TaskGroups groups={groupTasks(list, today)} />
            {onBoardProjects.some(isOpen) && (
              <section aria-labelledby="phone-project-tasks">
                <h2
                  id="phone-project-tasks"
                  className="mb-3 flex items-center gap-2 text-sm font-bold tracking-wide text-muted uppercase"
                >
                  {t("phoneProjectTasks")}
                  <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted tabular-nums">
                    {onBoardProjects.filter(isOpen).length}
                  </span>
                </h2>
                <ul className="grid grid-cols-1 gap-3">
                  {onBoardProjects.filter(isOpen).map((pt) => (
                    <li key={pt.id}>
                      <ProjectTaskCard task={pt} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      ) : layout === "table" ? (
        <TaskTable tasks={list} />
      ) : isManager ? (
        <ManagerTeamBreakdown
          teams={team ? [team] : teams.filter((x) => !x.isHidden && x.slug !== "management")}
          people={people}
          tasks={preShowList}
          today={today}
        />
      ) : (
        <TaskGroups groups={groupTasks(list, today)} />
      )}

      <div className="h-16 lg:hidden">
        <AddTaskButton label={t("add")} floating />
      </div>
    </LabelsProvider>
  );
}
