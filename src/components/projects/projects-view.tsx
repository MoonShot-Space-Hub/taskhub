"use client";

import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  GanttChart,
  LayoutList,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { archiveProjectAction } from "@/app/(app)/tasks/projects/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Project, ProjectStatus, ProjectTask, SubTask } from "@/server/projects";
import { ProjectForms, type FormState } from "./project-forms";
import { ProjectsTable } from "./projects-table";
import { Milestones } from "./milestones";
import { ProjectsTimeline } from "./projects-timeline";
import { FLOW_STAGES, hasFlow } from "@/lib/work-flow";
import { DatesLine, STATUS_TONE, StatusTag } from "./status-tag";

/** Status in words (colour is only a help). */
export function StatusPill({ status }: { status: ProjectStatus }) {
  const ts = useTranslations("status");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
        STATUS_TONE[status],
      )}
    >
      {ts(status)}
    </span>
  );
}

const VIEW_KEY = "projects-view";
const viewListeners = new Set<() => void>();
function subscribeView(fn: () => void) {
  viewListeners.add(fn);
  return () => viewListeners.delete(fn);
}
type ProjectsLayout = "cards" | "table" | "timeline";
function readView(): ProjectsLayout {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "table" || v === "timeline" ? v : "cards";
  } catch {
    return "cards";
  }
}

/** Projects per page (owner: 10). */
const PAGE_SIZE = 10;

const finished = (s: ProjectStatus) => s === "done" || s === "cancelled";

/** The repeat all open sub tasks of a task share ("none" when they differ or none). */
function sharedRepeat(task: ProjectTask): SubTask["repeat"] {
  const open = task.subTasks.filter((s) => !finished(s.status));
  const first = open[0]?.repeat ?? "none";
  return open.every((s) => s.repeat === first) ? first : "none";
}

function allSubs(p: Project) {
  return p.tasks.flatMap((t) => t.subTasks);
}

/** Projects list (AI Automation): search, person, open / done; tap a project to open it. */
export function ProjectsView({
  projects,
  canEdit,
  team,
  teamId,
  teamSlug,
  sops,
  names,
  today,
  meId,
  focus = null,
}: {
  /** Open this project (from search) on the right page. */
  focus?: string | null;
  /** SOPs a project may follow. */
  sops: { id: string; title: string }[];
  projects: Project[];
  canEdit: boolean;
  team: { id: string; name: string }[];
  /** The team whose projects these are (new projects go to it). */
  teamId: string;
  teamSlug: string;
  names: Record<string, string>;
  today: string;
  meId: string;
}) {
  const t = useTranslations("projects");
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState("");
  const focused = focus ? projects.find((p) => p.id === focus) : undefined;
  const [show, setShow] = useState<"open" | "done" | "all">(
    focused && finished(focused.status) ? "all" : "open",
  );
  const [form, setForm] = useState<FormState>(null);
  const [page, setPage] = useState(() => {
    if (!focused) return 0;
    const list = finished(focused.status) ? projects : projects.filter((p) => !finished(p.status));
    return Math.floor(Math.max(0, list.indexOf(focused)) / PAGE_SIZE);
  });
  // Cards (tree) or Table (like the team's Excel). Remembered on this device.
  const view = useSyncExternalStore(subscribeView, readView, () => "cards" as const);
  const chooseView = (v: ProjectsLayout) => {
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // Private mode: the choice is just not remembered.
    }
    viewListeners.forEach((fn) => fn());
  };

  const q = query.trim().toLowerCase();
  const visible = projects.filter((p) => {
    if (show === "open" && finished(p.status)) return false;
    if (show === "done" && p.status !== "done") return false;
    if (
      person &&
      p.ownerId !== person &&
      !p.tasks.some((x) => x.ownerId === person || x.subTasks.some((s) => s.ownerId === person))
    ) {
      return false;
    }
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.tasks.some(
        (x) =>
          x.title.toLowerCase().includes(q) ||
          x.subTasks.some((s) => s.title.toLowerCase().includes(q)),
      )
    );
  });

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1); // filters can shrink the list
  const pageItems = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const goTo = (n: number) => {
    setPage(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const subs = projects.filter((p) => !finished(p.status)).flatMap(allSubs);
  const openSubs = subs.filter((s) => !finished(s.status));
  const overdue = openSubs.filter((s) => s.endDate < today);
  const mine = openSubs.filter((s) => s.ownerId === meId);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">{t("intro")}</p>

      <ul className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {[
          { label: t("tileProjects"), value: projects.filter((p) => !finished(p.status)).length },
          { label: t("tileOpenSubTasks"), value: openSubs.length },
          {
            label: t("tileOverdue"),
            value: overdue.length,
            tone: overdue.length ? "text-red" : "",
          },
          { label: t("tileMine"), value: mine.length },
        ].map((x) => (
          <li key={x.label} className="rounded-xl border border-line bg-surface px-2 py-2 sm:p-3">
            <p className={cn("text-xl font-bold tabular-nums sm:text-2xl", x.tone)}>{x.value}</p>
            <p className="text-xs leading-tight text-muted sm:text-sm">{x.label}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button onClick={() => setForm({ mode: "project" })}>
            <Plus /> {t("newProject")}
          </Button>
        )}
        <Button variant="secondary" asChild>
          <a href={`/api/projects/export?team=${teamSlug}`}>
            <Download /> {t("downloadExcel")}
          </a>
        </Button>
      </div>

      <label className="relative block">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="pl-9"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-xl bg-sunken p-1"
          role="group"
          aria-label={t("viewLabel")}
        >
          {(["cards", "table", "timeline"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              onClick={() => chooseView(k)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold pointer-coarse:min-h-11",
                view === k ? "bg-surface text-ink shadow-xs" : "text-muted",
              )}
            >
              {k === "cards" ? (
                <LayoutList className="size-4" aria-hidden />
              ) : k === "table" ? (
                <Table2 className="size-4" aria-hidden />
              ) : (
                <GanttChart className="size-4" aria-hidden />
              )}
              {t(`views.${k}`)}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label={t("show")}>
          {(["open", "done", "all"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => setShow(k)}
              className={cn(
                "min-h-9 rounded-lg px-3 text-sm font-semibold pointer-coarse:min-h-11",
                show === k ? "bg-surface text-ink shadow-xs" : "text-muted",
              )}
            >
              {t(`showOptions.${k}`)}
            </button>
          ))}
        </div>
        <Select
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          aria-label={t("person")}
          className="min-h-9 w-auto flex-1 py-1 text-base sm:flex-none lg:text-sm pointer-coarse:min-h-11"
        >
          <option value="">{t("everyone")}</option>
          {team.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
          {projects.length === 0 ? t("empty") : t("noMatch")}
        </p>
      ) : view === "timeline" ? (
        // The Timeline shows every project that matches the filters (no pages).
        <ProjectsTimeline projects={visible} names={names} today={today} />
      ) : view === "table" ? (
        <ProjectsTable
          projects={pageItems}
          canEdit={canEdit}
          team={team}
          names={names}
          today={today}
          onForm={setForm}
        />
      ) : (
        <ul className="grid grid-cols-1 items-start gap-2 2xl:grid-cols-2">
          {pageItems.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              sops={sops}
              canEdit={canEdit}
              names={names}
              today={today}
              highlight={person}
              onForm={setForm}
              focused={p.id === focus}
            />
          ))}
        </ul>
      )}

      {pages > 1 && view !== "timeline" && (
        <nav
          aria-label={t("pagesLabel")}
          className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-2"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={current === 0}
            onClick={() => goTo(current - 1)}
          >
            <ChevronLeft /> {t("prevPage")}
          </Button>
          <span className="text-sm font-semibold text-muted tabular-nums">
            {t("pageOf", { page: current + 1, pages })}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={current >= pages - 1}
            onClick={() => goTo(current + 1)}
          >
            {t("nextPage")} <ChevronRight />
          </Button>
        </nav>
      )}

      <ProjectForms
        form={form}
        team={team}
        teamId={teamId}
        sops={sops}
        today={today}
        onClose={() => setForm(null)}
      />
    </div>
  );
}

/** A small progress bar with "x of y done" (in words, not only colour). */
function Progress({ done, total, tone }: { done: number; total: number; tone: string }) {
  const t = useTranslations("projects");
  if (total === 0) return null;
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <span
          className={cn("block h-full rounded-full", tone)}
          style={{ width: `${Math.round((done / total) * 100)}%` }}
        />
      </span>
      <span className="shrink-0 text-xs font-semibold text-muted tabular-nums">
        {t("doneOf", { done, total })}
      </span>
    </span>
  );
}

/**
 * One project as a tree:
 *   PROJECT (blue band)
 *    ├── Task (blue line)
 *    │     ├── Sub task (green line)
 */
function ProjectCard({
  project,
  sops,
  canEdit,
  names,
  today,
  highlight,
  onForm,
  focused = false,
}: {
  /** Opened from search: starts open and scrolls into view. */
  focused?: boolean;
  project: Project;
  sops: { id: string; title: string }[];
  canEdit: boolean;
  names: Record<string, string>;
  today: string;
  highlight: string;
  onForm: (f: FormState) => void;
}) {
  const t = useTranslations("projects");
  const te = useTranslations("errors");
  const [open, setOpen] = useState(focused);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const cardRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focused]);
  const [pending, startTransition] = useTransition();
  const subs = allSubs(project);
  const done = subs.filter((s) => s.status === "done").length;
  const live = subs.filter((s) => s.status !== "cancelled").length;
  const starts = subs
    .map((s) => s.startDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const ends = subs.map((s) => s.endDate).sort();

  return (
    // No overflow-hidden here: it cut off the status menu at the bottom of the card.
    <li
      ref={cardRef}
      className={cn(
        "scroll-mt-4 rounded-2xl border border-l-[6px] border-line border-l-ink bg-surface",
        focused && "ring-2 ring-ink/40",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-2 rounded-tr-2xl p-3 text-left hover:bg-sunken/60 sm:p-4"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="rounded-md bg-ink px-1.5 py-0.5 text-xs font-bold text-ink-foreground">
              #{project.srNo}
            </span>
            <span className="text-xs font-semibold tracking-wide text-ink uppercase">
              {t("levelProject")}
            </span>
          </span>
          <span className="mt-1 block text-lg leading-snug font-bold [overflow-wrap:anywhere]">
            {project.name}
          </span>
          <span className="mt-0.5 block text-sm text-muted">
            {[
              project.ownerId ? names[project.ownerId] : "",
              t("taskCount", { count: project.tasks.length }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <DatesLine
            className="mt-1"
            start={project.startDate ?? starts[0] ?? null}
            end={project.endDate ?? ends[ends.length - 1] ?? null}
            createdAt={project.createdAt}
            finished={finished(project.status)}
            today={today}
          />
          <span className="mt-2 block">
            <Progress done={done} total={live} tone="bg-ink" />
          </span>
        </span>
        <ChevronDown
          className={cn(
            "mt-1 size-5 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2 sm:px-4">
        <StatusTag level="project" id={project.id} status={project.status} canEdit={canEdit} />
        {canEdit && (
          <span className="ml-auto flex items-center gap-1">
            {!open && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onForm({ mode: "task", projectId: project.id })}
              >
                <Plus /> {t("addTask")}
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onForm({ mode: "project", project })}
              aria-label={t("editProject")}
              title={t("editProject")}
            >
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-red"
              onClick={() => setConfirmArchive(true)}
              aria-label={t("archive")}
              title={t("archive")}
            >
              <Trash2 />
            </Button>
          </span>
        )}
      </div>

      {confirmArchive && (
        <div className="flex flex-wrap items-center gap-2 border-t border-red/40 bg-red/5 px-3 py-3 sm:px-4">
          <p className="w-full text-sm">{t("archiveConfirm")}</p>
          <Button
            size="sm"
            variant="danger"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await archiveProjectAction(project.id);
                if (!r.ok) toast.error(te("generic"));
              })
            }
          >
            <Trash2 /> {t("archiveYes")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(false)}>
            {t("cancel")}
          </Button>
        </div>
      )}

      {open && (
        <div className="flex flex-col gap-3 border-t border-line px-3 pt-3 pb-4 sm:px-4">
          {project.details && (
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-muted">
              {project.details}
            </p>
          )}

          <ProjectFlow project={project} sops={sops} />

          <Milestones
            projectId={project.id}
            milestones={project.milestones}
            canEdit={canEdit}
            today={today}
          />

          {/* Tasks hang from the project on a blue line. */}
          {project.tasks.length === 0 ? (
            <p className="text-sm text-muted">{t("noTasks")}</p>
          ) : (
            <ol className="ml-1 flex flex-col gap-4 border-l-2 border-ink/40 pl-3 sm:ml-2 sm:pl-4">
              {project.tasks.map((task, i) => (
                <TaskBlock
                  key={task.id}
                  number={i + 1}
                  task={task}
                  projectId={project.id}
                  canEdit={canEdit}
                  names={names}
                  today={today}
                  highlight={highlight}
                  onForm={onForm}
                />
              ))}
            </ol>
          )}
          {canEdit && (
            <div>
              <Button size="sm" onClick={() => onForm({ mode: "task", projectId: project.id })}>
                <Plus /> {t("addTask")}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function TaskBlock({
  number,
  task,
  projectId,
  canEdit,
  names,
  today,
  highlight,
  onForm,
}: {
  number: number;
  task: ProjectTask;
  projectId: string;
  canEdit: boolean;
  names: Record<string, string>;
  today: string;
  highlight: string;
  onForm: (f: FormState) => void;
}) {
  const t = useTranslations("projects");
  const done = task.subTasks.filter((s) => s.status === "done").length;
  const live = task.subTasks.filter((s) => s.status !== "cancelled").length;
  const subStarts = task.subTasks
    .map((s) => s.startDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const subEnds = task.subTasks.map((s) => s.endDate).sort();
  return (
    <li className="relative">
      {/* ├── branch from the project line */}
      <span className="absolute top-6 -left-3 h-0.5 w-3 bg-ink/40 sm:-left-4 sm:w-4" aria-hidden />
      <div className="rounded-xl border border-ink/25 bg-ink/[0.04]">
        <div className="flex items-start gap-1 px-3 pt-2.5 pb-1">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-ink uppercase">
              {t("levelTask")} {number}
            </p>
            <p className="leading-snug font-semibold [overflow-wrap:anywhere]">{task.title}</p>
            {task.ownerId && (
              <p className="text-xs font-semibold text-text">{names[task.ownerId] ?? "—"}</p>
            )}
          </div>
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              className="size-9"
              onClick={() => onForm({ mode: "task", projectId, task })}
              aria-label={t("editTask", { task: task.title })}
            >
              <Pencil />
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-1.5 px-3 pb-2.5">
          <DatesLine
            start={task.startDate ?? subStarts[0] ?? null}
            end={task.endDate ?? subEnds[subEnds.length - 1] ?? null}
            createdAt={task.createdAt}
            finished={finished(task.status)}
            today={today}
          />
          <StatusTag
            level="task"
            id={task.id}
            status={task.status}
            canEdit={canEdit}
            repeat={sharedRepeat(task)}
          />
          <Progress done={done} total={live} tone="bg-green" />
        </div>
      </div>

      {/* Sub tasks hang from the task on a green line. */}
      {(task.subTasks.length > 0 || canEdit) && (
        <ul className="mt-2 ml-3 flex flex-col gap-2 border-l-2 border-green/50 pl-3">
          {task.subTasks.map((s) => (
            <SubTaskRow
              key={s.id}
              sub={s}
              canEdit={canEdit}
              names={names}
              today={today}
              dim={Boolean(highlight) && s.ownerId !== highlight}
              onEdit={() => onForm({ mode: "sub", projectTaskId: task.id, sub: s })}
            />
          ))}
          {canEdit && (
            <li className="relative">
              <span className="absolute top-1/2 -left-3 h-0.5 w-3 bg-green/50" aria-hidden />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onForm({ mode: "sub", projectTaskId: task.id })}
              >
                <Plus /> {t("addSubTask")}
              </Button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

function SubTaskRow({
  sub,
  canEdit,
  names,
  today,
  dim,
  onEdit,
}: {
  sub: SubTask;
  canEdit: boolean;
  names: Record<string, string>;
  today: string;
  dim: boolean;
  onEdit: () => void;
}) {
  const t = useTranslations("projects");
  const { openTask } = useTaskSheet();
  return (
    <li className={cn("relative", dim && "opacity-50")}>
      {/* └── branch from the task line */}
      <span className="absolute top-5 -left-3 h-0.5 w-3 bg-green/50" aria-hidden />
      <div className="rounded-lg border border-l-4 border-line border-l-green/60 bg-surface">
        <div className="flex items-start gap-1 pt-2 pr-1 pl-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug font-medium [overflow-wrap:anywhere]">{sub.title}</p>
            <p className="text-xs font-semibold text-text">{names[sub.ownerId] ?? "—"}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => openTask(sub.id)}
            aria-label={t("openTask", { task: sub.title })}
          >
            <ExternalLink />
          </Button>
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              className="size-9"
              onClick={onEdit}
              aria-label={t("editSubTask", { task: sub.title })}
            >
              <Pencil />
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-1.5 px-3 pb-2">
          <DatesLine
            start={sub.startDate}
            end={sub.endDate}
            createdAt={sub.createdAt}
            finished={finished(sub.status)}
            today={today}
          />
          <StatusTag
            level="sub"
            id={sub.id}
            status={sub.status}
            canEdit={canEdit}
            repeat={sub.repeat}
          />
        </div>
      </div>
    </li>
  );
}

/** "Follows SOP: …" and the project's way of working (only the filled steps). */
function ProjectFlow({
  project,
  sops,
}: {
  project: Project;
  sops: { id: string; title: string }[];
}) {
  const t = useTranslations("projects");
  const sop = project.sopId ? sops.find((s) => s.id === project.sopId) : null;
  if (!sop && !hasFlow(project.flow)) return null;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line p-3">
      {sop && (
        <a
          href={`/sops?q=${encodeURIComponent(sop.title)}`}
          className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-ink underline"
        >
          <BookOpen className="size-4" aria-hidden />
          {t("followsSop", { title: sop.title })}
        </a>
      )}
      {hasFlow(project.flow) && (
        <ol className="flex flex-col gap-2">
          {FLOW_STAGES.filter((s) => project.flow[s]).map((stage) => (
            <li key={stage} className="flex gap-3">
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-ink-foreground"
                aria-hidden
              >
                {FLOW_STAGES.indexOf(stage) + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t(`stages.${stage}`)}</span>
                <span className="block text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {project.flow[stage]}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
