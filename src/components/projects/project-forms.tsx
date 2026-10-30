"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveProjectTaskAction,
  saveProjectAction,
  saveProjectTaskAction,
  saveSubTaskAction,
} from "@/app/(app)/tasks/projects/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { workingDaysInclusive } from "@/lib/projects";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
import type { Project, ProjectStatus, ProjectTask, SubTask } from "@/server/projects";

export type FormState =
  | null
  | { mode: "project"; project?: Project }
  | { mode: "task"; projectId: string; task?: ProjectTask }
  | { mode: "sub"; projectTaskId: string; sub?: SubTask };

const STATUSES: ProjectStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
  "cancelled",
];

type Team = { id: string; name: string }[];

/** One sheet for: new / edit project, project task, sub task. */
export function ProjectForms({
  form,
  team,
  teamId,
  today,
  onClose,
}: {
  form: FormState;
  team: Team;
  /** New projects go to this team. */
  teamId: string;
  today: string;
  onClose: () => void;
}) {
  if (!form) return null;
  if (form.mode === "project")
    return <ProjectForm project={form.project} team={team} teamId={teamId} onClose={onClose} />;
  if (form.mode === "task") {
    return <TaskForm projectId={form.projectId} task={form.task} team={team} onClose={onClose} />;
  }
  return (
    <SubTaskForm
      projectTaskId={form.projectTaskId}
      sub={form.sub}
      team={team}
      today={today}
      onClose={onClose}
    />
  );
}

function useSave(onClose: () => void) {
  const t = useTranslations("projects");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(t("saved"));
        onClose();
      } else setError(t(`errors.${result.error ?? "generic"}`));
    });
  };
  return { error, pending, run };
}

function PersonSelect({
  team,
  value,
  onChange,
  required = false,
}: {
  team: Team;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">—</option>
      {team.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  );
}

function StatusSelect({
  value,
  onChange,
  hideNotStarted = false,
}: {
  value: ProjectStatus;
  onChange: (v: ProjectStatus) => void;
  hideNotStarted?: boolean;
}) {
  const ts = useTranslations("status");
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as ProjectStatus)}>
      {STATUSES.filter((s) => !hideNotStarted || s !== "not_started").map((s) => (
        <option key={s} value={s}>
          {ts(s)}
        </option>
      ))}
    </Select>
  );
}

/** Start / end date pickers with the working days (NOD) under them. */
function DatesFields({
  start,
  end,
  onStart,
  onEnd,
}: {
  start: string;
  end: string;
  onStart: (v: string) => void;
  onEnd: (v: string) => void;
}) {
  const t = useTranslations("projects");
  const calendar = useWorkCalendar();
  const nod = workingDaysInclusive(start || null, end || null, calendar);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("sd")}>
          <Input type="date" value={start} onChange={(e) => onStart(e.target.value)} />
        </Field>
        <Field label={t("ed")}>
          <Input
            type="date"
            min={start || undefined}
            value={end}
            onChange={(e) => onEnd(e.target.value)}
          />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted">
        {nod !== null ? t("nodLong", { count: nod }) : t("nodHint")}
      </p>
    </>
  );
}

function ProjectForm({
  project,
  team,
  teamId,
  onClose,
}: {
  project?: Project;
  team: Team;
  teamId: string;
  onClose: () => void;
}) {
  const t = useTranslations("projects");
  const [name, setName] = useState(project?.name ?? "");
  const [details, setDetails] = useState(project?.details ?? "");
  const [ownerId, setOwnerId] = useState(project?.ownerId ?? "");
  const [startDate, setStartDate] = useState(project?.startDate ?? "");
  const [endDate, setEndDate] = useState(project?.endDate ?? "");
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? "not_started");
  const { error, pending, run } = useSave(onClose);
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={project ? t("editProject") : t("newProject")}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            saveProjectAction({
              id: project?.id ?? null,
              teamId,
              name,
              details,
              ownerId: ownerId || null,
              status,
              startDate: startDate || null,
              endDate: endDate || null,
            }),
          );
        }}
      >
        <Field label={t("projectName")}>
          <Input
            required
            autoFocus
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t("owner")}>
          <PersonSelect team={team} value={ownerId} onChange={setOwnerId} />
        </Field>
        <Field label={t("status")}>
          <StatusSelect value={status} onChange={setStatus} />
        </Field>
        <DatesFields start={startDate} end={endDate} onStart={setStartDate} onEnd={setEndDate} />
        <Field label={t("details")}>
          <Textarea value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !name.trim()}>
          <Save /> {t("save")}
        </Button>
      </form>
    </Sheet>
  );
}

function TaskForm({
  projectId,
  task,
  team,
  onClose,
}: {
  projectId: string;
  task?: ProjectTask;
  team: Team;
  onClose: () => void;
}) {
  const t = useTranslations("projects");
  const [title, setTitle] = useState(task?.title ?? "");
  const [ownerId, setOwnerId] = useState(task?.ownerId ?? "");
  const [startDate, setStartDate] = useState(task?.startDate ?? "");
  const [endDate, setEndDate] = useState(task?.endDate ?? "");
  const [status, setStatus] = useState<ProjectStatus>(task?.status ?? "not_started");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const { error, pending, run } = useSave(onClose);
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={task ? t("editTaskTitle") : t("addTask")}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            saveProjectTaskAction({
              id: task?.id ?? null,
              projectId,
              title,
              ownerId: ownerId || null,
              status,
              startDate: startDate || null,
              endDate: endDate || null,
            }),
          );
        }}
      >
        <Field label={t("taskName")}>
          <Input
            required
            autoFocus
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label={t("owner")}>
          <PersonSelect team={team} value={ownerId} onChange={setOwnerId} />
        </Field>
        <Field label={t("status")}>
          <StatusSelect value={status} onChange={setStatus} />
        </Field>
        <DatesFields start={startDate} end={endDate} onStart={setStartDate} onEnd={setEndDate} />
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending || !title.trim()}>
          <Save /> {t("save")}
        </Button>
        {task &&
          (confirmArchive ? (
            <div className="flex flex-col gap-2 rounded-xl border border-red/40 p-3">
              <p>{t("archiveTaskConfirm")}</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="danger"
                  disabled={pending}
                  onClick={() => run(() => archiveProjectTaskAction(task.id))}
                >
                  {t("archiveYes")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmArchive(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="danger" onClick={() => setConfirmArchive(true)}>
              {t("archiveTask")}
            </Button>
          ))}
      </form>
    </Sheet>
  );
}

function SubTaskForm({
  projectTaskId,
  sub,
  team,
  today,
  onClose,
}: {
  projectTaskId: string;
  sub?: SubTask;
  team: Team;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("projects");
  const [title, setTitle] = useState(sub?.title ?? "");
  const [ownerId, setOwnerId] = useState(sub?.ownerId ?? "");
  const [startDate, setStartDate] = useState(sub?.startDate ?? today);
  const [endDate, setEndDate] = useState(sub?.endDate ?? "");
  const [status, setStatus] = useState<ProjectStatus>(sub?.status ?? "not_started");
  const [repeat, setRepeat] = useState<Repeat>(sub?.repeat ?? "none");
  const [blocker, setBlocker] = useState("");
  const tr = useTranslations("repeat");
  const { error, pending, run } = useSave(onClose);
  const calendar = useWorkCalendar();
  const nod = workingDaysInclusive(startDate || null, endDate || null, calendar);
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={sub ? t("editSubTaskTitle") : t("addSubTask")}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            saveSubTaskAction({
              id: sub?.id ?? null,
              projectTaskId,
              title,
              ownerId,
              startDate,
              endDate,
              status,
              repeat,
              blocker,
            }),
          );
        }}
      >
        <Field label={t("subTaskName")}>
          <Input
            required
            autoFocus
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label={t("doneBy")}>
          <PersonSelect team={team} value={ownerId} onChange={setOwnerId} required />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t("sd")}>
            <Input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
          <Field label={t("ed")}>
            <Input
              type="date"
              required
              min={startDate || undefined}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
        </div>
        <p className="-mt-2 text-sm text-muted">
          {nod !== null ? t("nodLong", { count: nod }) : t("nodHint")}
        </p>
        <Field label={t("repeats")}>
          <Select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
            {REPEATS.map((r) => (
              <option key={r} value={r}>
                {tr(r)}
              </option>
            ))}
          </Select>
        </Field>
        {/* A new sub task starts as "Not started"; the person moves it on from their Tasks. */}
        {sub && (
          <Field label={t("status")}>
            <StatusSelect
              value={status}
              onChange={setStatus}
              hideNotStarted={sub.status !== "not_started"}
            />
          </Field>
        )}
        {sub && status === "blocked" && sub.status !== "blocked" && (
          <Field label={t("whatBlocks")}>
            <Input
              required
              maxLength={1000}
              value={blocker}
              onChange={(e) => setBlocker(e.target.value)}
            />
          </Field>
        )}
        {!sub && <p className="text-sm text-muted">{t("subTaskHint")}</p>}
        {error && <ErrorText>{error}</ErrorText>}
        <Button
          type="submit"
          size="lg"
          block
          disabled={pending || !title.trim() || !ownerId || !startDate || !endDate}
        >
          <Save /> {t("save")}
        </Button>
      </form>
    </Sheet>
  );
}
