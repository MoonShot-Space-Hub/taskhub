"use client";

import { Archive, ChevronDown, Download, ExternalLink, Pencil, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { archiveProjectAction } from "@/app/(app)/tasks/projects/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { Project, ProjectStatus, ProjectTask, SubTask } from "@/server/projects";
import { ProjectForms, type FormState } from "./project-forms";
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

const finished = (s: ProjectStatus) => s === "done" || s === "cancelled";

function allSubs(p: Project) {
  return p.tasks.flatMap((t) => t.subTasks);
}

/** Projects list (AI Automation): search, person, open / done; tap a project to open it. */
export function ProjectsView({
  projects,
  canEdit,
  team,
  names,
  today,
  meId,
}: {
  projects: Project[];
  canEdit: boolean;
  team: { id: string; name: string }[];
  names: Record<string, string>;
  today: string;
  meId: string;
}) {
  const t = useTranslations("projects");
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState("");
  const [show, setShow] = useState<"open" | "done" | "all">("open");
  const [form, setForm] = useState<FormState>(null);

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
          <a href="/api/projects/export">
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
        <div className="inline-flex rounded-xl bg-sunken p-1" role="group" aria-label={t("show")}>
          {(["open", "done", "all"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => setShow(k)}
              className={cn(
                "min-h-9 rounded-lg px-3 text-sm font-semibold",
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
          className="min-h-9 w-auto flex-1 py-1 text-sm sm:flex-none"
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
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              canEdit={canEdit}
              names={names}
              today={today}
              highlight={person}
              onForm={setForm}
            />
          ))}
        </ul>
      )}

      <ProjectForms form={form} team={team} today={today} onClose={() => setForm(null)} />
    </div>
  );
}

function ProjectCard({
  project,
  canEdit,
  names,
  today,
  highlight,
  onForm,
}: {
  project: Project;
  canEdit: boolean;
  names: Record<string, string>;
  today: string;
  highlight: string;
  onForm: (f: FormState) => void;
}) {
  const t = useTranslations("projects");
  const te = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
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
    <li
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-surface",
        open ? "border-ink/40 p-4" : "border-line",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-start gap-2 rounded-2xl text-left",
          !open && "p-4 hover:bg-sunken",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-muted">#{project.srNo}</span>
            <span className="text-lg font-semibold [overflow-wrap:anywhere]">{project.name}</span>
            <StatusPill status={project.status} />
          </span>
          <span className="mt-1 block text-sm text-muted">
            {[
              project.ownerId ? t("ownerValue", { name: names[project.ownerId] ?? "—" }) : "",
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
          {live > 0 && (
            <span className="mt-2 flex items-center gap-2">
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <span
                  className="block h-full bg-green"
                  style={{ width: `${Math.round((done / live) * 100)}%` }}
                />
              </span>
              <span className="text-xs font-semibold text-muted tabular-nums">
                {t("doneOf", { done, total: live })}
              </span>
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "mt-1 size-5 shrink-0 text-muted transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open && (
        <>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{t("status")}:</span>
            <StatusTag level="project" id={project.id} status={project.status} canEdit={canEdit} />
          </p>
          {project.details && <p className="text-sm whitespace-pre-wrap">{project.details}</p>}
          {canEdit && (
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => onForm({ mode: "task", projectId: project.id })}>
                <Plus /> {t("addTask")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onForm({ mode: "project", project })}
              >
                <Pencil /> {t("editProject")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(true)}>
                <Archive /> {t("archive")}
              </Button>
            </div>
          )}
          {confirmArchive && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red/40 p-3">
              <p className="w-full">{t("archiveConfirm")}</p>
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
                <Archive /> {t("archiveYes")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(false)}>
                {t("cancel")}
              </Button>
            </div>
          )}

          {project.tasks.length === 0 ? (
            <p className="text-sm text-muted">{t("noTasks")}</p>
          ) : (
            <ol className="flex flex-col gap-3">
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
        </>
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
  const subStarts = task.subTasks
    .map((s) => s.startDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const subEnds = task.subTasks.map((s) => s.endDate).sort();
  return (
    <li className="rounded-xl border border-line">
      <div className="flex items-start gap-2 border-b border-line bg-sunken/50 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="text-muted">{number}.</span>
            <span className="[overflow-wrap:anywhere]">{task.title}</span>
            <StatusTag level="task" id={task.id} status={task.status} canEdit={canEdit} />
          </p>
          <p className="text-xs text-muted">
            {[
              task.ownerId ? t("ownerValue", { name: names[task.ownerId] ?? "—" }) : "",
              task.subTasks.length ? t("doneOf", { done, total: task.subTasks.length }) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <DatesLine
            start={task.startDate ?? subStarts[0] ?? null}
            end={task.endDate ?? subEnds[subEnds.length - 1] ?? null}
            createdAt={task.createdAt}
            finished={finished(task.status)}
            today={today}
          />
        </div>
        {canEdit && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onForm({ mode: "task", projectId, task })}
            aria-label={t("editTask", { task: task.title })}
          >
            <Pencil />
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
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
      </ul>
      {canEdit && (
        <div className="px-3 py-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onForm({ mode: "sub", projectTaskId: task.id })}
          >
            <Plus /> {t("addSubTask")}
          </Button>
        </div>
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
    <li className={cn("flex items-start gap-2 px-3 py-2", dim && "opacity-50")}>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium [overflow-wrap:anywhere]">{sub.title}</span>
          <StatusTag level="sub" id={sub.id} status={sub.status} canEdit={canEdit} />
        </p>
        <p className="text-xs font-medium text-text">{names[sub.ownerId] ?? "—"}</p>
        <DatesLine
          start={sub.startDate}
          end={sub.endDate}
          createdAt={sub.createdAt}
          finished={finished(sub.status)}
          today={today}
        />
      </div>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => openTask(sub.id)}
        aria-label={t("openTask", { task: sub.title })}
      >
        <ExternalLink />
      </Button>
      {canEdit && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onEdit}
          aria-label={t("editSubTask", { task: sub.title })}
        >
          <Pencil />
        </Button>
      )}
    </li>
  );
}
