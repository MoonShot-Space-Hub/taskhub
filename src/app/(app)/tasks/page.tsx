import { FileSpreadsheet } from "lucide-react";
import type { Metadata } from "next";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LabelChip } from "@/components/tasks/label-chip";
import { LabelsProvider } from "@/components/tasks/labels-context";
import { SavedViews } from "@/components/tasks/saved-views";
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
  matchesShow,
  type ShowFilter,
} from "@/lib/tasks/model";
import { LAYOUTS, boardTasks, cleanViewQuery } from "@/lib/tasks/views";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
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
 * Tasks: For me / I gave / My team / All (by access) · chips Open · Overdue · Blocked · Finished ·
 * team filter · label filter · saved views · shown as a grouped list, a Board or a Table (`layout`). Everything is in
 * the address, so dashboard tiles can link straight to a filtered list
 * (e.g. /tasks?view=all&show=overdue&team=…).
 */
export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("taskList");
  const tt = await getTranslations("tasks");
  const ti = await getTranslations("taskImport");
  const [allTasks, { teams, people }, labels, labelIds, savedViews] = await Promise.all([
    loadVisibleTasks(),
    loadDirectory(),
    loadLabels(),
    loadTaskLabelIds(),
    loadSavedViews(),
  ]);
  const tasks = allTasks.map((task) => ({ ...task, labelIds: labelIds.get(task.id) ?? [] }));
  const today = istDate();

  const companyView = hasCompanyView(me);
  const isLead = effectiveLevel(me) === "LEAD";
  const views: View[] = ["mine", "given", "team", ...(companyView ? (["all"] as View[]) : [])];
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === "string" && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : fallback;

  const view = pick(params.view, views, "mine");
  const show = pick(params.show, SHOW_FILTERS, "open");
  const layout = pick(params.layout, LAYOUTS, "list");
  const teamSlug = typeof params.team === "string" ? params.team : "";
  const team = teams.find((x) => x.slug === teamSlug);
  const personId = typeof params.person === "string" ? params.person : "";
  const person = people.find((p) => p.id === personId);
  const labelId = typeof params.label === "string" ? params.label : "";
  const label = labels.find((l) => l.id === labelId);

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
  const givenCounts = view === "given" && !person ? givenSummary(list, today) : null;
  // The board's "Open" also shows what was finished this week, so Done is not empty.
  const onBoard = layout === "board" && show === "open" ? boardTasks(list, today) : null;
  list = list.filter((task) => matchesShow(task, show as ShowFilter, today));

  const queryWith = (changes: Record<string, string>) => {
    const next = new URLSearchParams({
      view,
      show,
      ...(team ? { team: team.slug } : {}),
      ...(person ? { person: person.id } : {}),
      ...(label ? { label: label.id } : {}),
      ...(layout !== "list" ? { layout } : {}),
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{tt("title")}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <ListCalendarSwitch current={layout} query={queryWith({ layout: "" })} />
          <Link
            href="/tasks/import"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 font-semibold hover:bg-sunken"
          >
            <FileSpreadsheet className="size-5" aria-hidden />
            {ti("link")}
          </Link>
          <div className="hidden lg:block">
            <AddTaskButton label={t("add")} />
          </div>
        </div>
      </div>

      {person ? (
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <span className="font-semibold">{t("personFilter", { name: person.name })}</span>
          <Link href={href({ person: "" })} className="text-ink underline">
            {t("clearPerson")}
          </Link>
        </p>
      ) : (
        <nav
          className={
            views.length === 4
              ? "mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:inline-grid lg:w-auto"
              : "mb-3 grid grid-cols-3 gap-2 lg:inline-grid lg:w-auto"
          }
          aria-label={tt("title")}
        >
          {views.map((v) => (
            <Link
              key={v}
              href={href({ view: v, team: v === "all" ? (team?.slug ?? "") : "" })}
              aria-current={view === v ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center justify-center rounded-xl border px-4 font-semibold",
                view === v
                  ? "border-ink bg-ink/10 text-ink"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {t(`views.${v}`)}
            </Link>
          ))}
        </nav>
      )}

      <div className="-mx-4 mb-3 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {SHOW_FILTERS.map((s) => (
          <Link
            key={s}
            href={href({ show: s })}
            className={chip(show === s)}
            aria-current={show === s ? "true" : undefined}
          >
            {t(`shows.${s}`)}
          </Link>
        ))}
      </div>

      {(view === "all" || view === "team") && !person && (
        <div className="-mx-4 mb-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
          <Link href={href({ team: "" })} className={chip(!team)}>
            {t("allTeams")}
          </Link>
          {teams
            .filter((x) => !x.isHidden && (view === "all" || myTeams.includes(x.id)))
            .map((x) => (
              <Link key={x.id} href={href({ team: x.slug })} className={chip(team?.id === x.id)}>
                {x.name}
              </Link>
            ))}
        </div>
      )}

      {/* Labels and saved views share one row — fewer stacked rows of chips
          (owner, 2026-11-26: the filter area "looking too messy"). */}
      <div className="-mx-4 mb-3 no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {labels.length > 0 && (
          <>
            <Link href={href({ label: "" })} className={chip(!label)}>
              {t("anyLabel")}
            </Link>
            {labels.map((l) => (
              <Link
                key={l.id}
                href={href({ label: l.id })}
                aria-current={label?.id === l.id ? "true" : undefined}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-2",
                  label?.id === l.id ? "border-ink bg-ink/10" : "border-transparent",
                )}
              >
                <LabelChip label={l} className="text-sm" />
              </Link>
            ))}
          </>
        )}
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
        <TaskBoard tasks={onBoard ?? list} />
      ) : layout === "table" ? (
        <TaskTable tasks={list} />
      ) : (
        <TaskGroups groups={groupTasks(list, today)} />
      )}

      <div className="h-16 lg:hidden">
        <AddTaskButton label={t("add")} floating />
      </div>
    </LabelsProvider>
  );
}
