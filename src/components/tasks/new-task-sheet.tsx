"use client";

import { Mic, Plus, Square, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { acceptRequestAction, makeTaskFromMessageAction } from "@/app/(app)/messages/actions";
import {
  assignablePeopleAction,
  assignableTeamsAction,
  assignTaskToTeamAction,
  attachTaskFileAction,
  createTaskAction,
  prepareTaskUploadAction,
} from "@/app/(app)/tasks/actions";
import {
  newProjectTeamsAction,
  projectChoicesAction,
  saveProjectAction,
  saveProjectTaskAction,
  saveSubTaskAction,
} from "@/app/(app)/tasks/projects/actions";
import { AudioPlayer } from "@/components/audio-player";
import { useRecorder } from "@/components/notes/note-tools";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { baseMime, CHAT_BUCKET } from "@/lib/chat-files";
import { dueDateChips, earliestNewTaskDate } from "@/lib/dates";
import { clockTime, MAX_RECORDING_SECONDS } from "@/lib/notes";
import { workingDueChips } from "@/lib/workdays";
import { PRIORITIES, TASK_KINDS, type Priority, type TaskKind } from "@/lib/tasks/model";
import { REPEATS, type Repeat } from "@/lib/tasks/repeat";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { SmartFillBox } from "./smart-fill";
import { useTaskSheet, type NewTaskOptions } from "./task-sheet-provider";
import type { ProjectChoice } from "@/server/projects";

/**
 * Golden rule 2: What · Who · By when. Priority optional (Medium).
 * Owner (2026-10-30): first choose "General work" or "Project work". Project work: pick
 * the project, then add a sub task under one of its main tasks, or a new main task —
 * without opening Projects. Owner (2026-11-23): "+ New project" starts a project right
 * here too (its first main task is this task).
 */
const NEW_MAIN = "__new_main__";
const NEW_PROJECT = "__new_project__";

export function NewTaskSheet({
  options,
  onClose,
}: {
  options: NewTaskOptions;
  onClose: () => void;
}) {
  const t = useTranslations("taskNew");
  const tp = useTranslations("priority");
  const tr = useTranslations("repeat");
  const te = useTranslations("errors");
  const { meId, names, aiReady, isManager } = useTaskSheet();
  const calendar = useWorkCalendar();
  const chips = workingDueChips(dueDateChips().today, calendar);
  const earliest = earliestNewTaskDate();

  const [people, setPeople] = useState<{ id: string; name: string; teamId: string }[] | null>(null);
  const [title, setTitle] = useState(options.title ?? "");
  const [ownerId, setOwnerId] = useState(options.ownerId ?? meId);
  const [dueDate, setDueDate] = useState(
    options.dueDate && options.dueDate >= earliest ? options.dueDate : chips.today,
  );
  // The Manager's simplified "assign to a team" form (owner, 2026-11-26): what,
  // which team, by when — no person picker, no General/Project-work choice.
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [teamId, setTeamId] = useState("");
  // Task or Record (owner, 2026-11-27): same team-assign flow either way, except
  // "Record" also offers a voice recording, attached to the task once it's made
  // (the task has no id to attach to until assignTaskToTeamAction returns).
  const [entryKind, setEntryKind] = useState<TaskKind>("task");
  const [recording, setRecording] = useState<{ blob: Blob; name: string } | null>(null);
  const recorder = useRecorder((blob, name) => setRecording({ blob, name }));
  const recordingUrl = useMemo(
    () => (recording ? URL.createObjectURL(recording.blob) : null),
    [recording],
  );
  useEffect(() => {
    if (recordingUrl) return () => URL.revokeObjectURL(recordingUrl);
  }, [recordingUrl]);
  const [priority, setPriority] = useState<Priority>("medium");
  const [details, setDetails] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("none");
  // "General work" or "Project work" (projects this person may change).
  const [kind, setKind] = useState<"general" | "project">("general");
  const [projects, setProjects] = useState<ProjectChoice[]>([]);
  const [projectId, setProjectId] = useState("");
  /** A main task id (→ new sub task under it) or NEW_MAIN (→ new main task). */
  const [target, setTarget] = useState(NEW_MAIN);
  const [startDate, setStartDate] = useState(chips.today);
  /** Teams where this person may start a project ("+ New project"). */
  const [projectTeams, setProjectTeams] = useState<{ id: string; name: string }[]>([]);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectTeam, setNewProjectTeam] = useState("");
  const isNewProject = projectId === NEW_PROJECT;
  const project = projects.find((p) => p.id === projectId);
  const pickProject = (id: string) => {
    setProjectId(id);
    setTarget(projects.find((p) => p.id === id)?.tasks[0]?.id ?? NEW_MAIN);
  };
  const tpr = useTranslations("projects");
  const plainTask = !options.from;
  // Message/request-to-task conversions keep the usual form even for a Manager —
  // only the plain "Assign a task" entry points get the simplified team flow.
  const managerSimple = isManager && plainTask;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let alive = true;
    if (managerSimple) {
      assignableTeamsAction().then((list) => {
        if (!alive) return;
        setTeams(list);
        setTeamId((current) => current || (list[0]?.id ?? ""));
      });
      return () => {
        alive = false;
      };
    }
    assignablePeopleAction().then((list) => alive && setPeople(list));
    if (plainTask) {
      projectChoicesAction().then((list) => alive && setProjects(list));
      newProjectTeamsAction().then((choice) => {
        if (!alive) return;
        setProjectTeams(choice.teams);
        setNewProjectTeam(choice.defaultTeamId ?? "");
      });
    }
    return () => {
      alive = false;
    };
  }, [plainTask, managerSimple]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      if (managerSimple) {
        if (!teamId) return setError(t("pickTeam"));
        const saved = await assignTaskToTeamAction({ title, teamId, dueDate, kind: entryKind });
        if (!saved.ok || !saved.id) {
          setError(te(`task.${saved.ok ? "generic" : saved.error}`));
          return;
        }
        // The recording attaches after the task exists; a failure here doesn't
        // undo the task itself — it was already made.
        if (recording) {
          const mime = baseMime(recording.blob.type || "audio/webm");
          const prepared = await prepareTaskUploadAction(saved.id, {
            name: recording.name,
            mime,
            size: recording.blob.size,
          });
          if (prepared.ok) {
            const { error: uploadError } = await createBrowserSupabase()
              .storage.from(CHAT_BUCKET)
              .uploadToSignedUrl(prepared.path, prepared.token, recording.blob, {
                contentType: mime,
              });
            if (!uploadError) {
              await attachTaskFileAction(saved.id, {
                path: prepared.path,
                name: recording.name,
                mime,
                size: recording.blob.size,
              });
            }
          }
        }
        toast.success(t("created", { code: saved.code ?? "" }));
        onClose();
        return;
      }
      if (kind === "project") {
        if (!projectId) return setError(t("pickProject"));
        const start = startDate > dueDate ? dueDate : startDate;
        let inProject = projectId;
        if (isNewProject) {
          if (!newProjectName.trim()) return setError(t("newProjectNameNeeded"));
          const made = await saveProjectAction({
            id: null,
            teamId: newProjectTeam || null,
            name: newProjectName,
            ownerId: meId,
          });
          if (!made.ok) return setError(tpr(`errors.${made.error}`));
          if (!made.id) return setError(tpr("errors.generic"));
          inProject = made.id;
        }
        const saved =
          target === NEW_MAIN || isNewProject
            ? await saveProjectTaskAction({
                id: null,
                projectId: inProject,
                title,
                ownerId: ownerId || null,
                status: "not_started",
                startDate: start,
                endDate: dueDate,
              })
            : await saveSubTaskAction({
                id: null,
                projectTaskId: target,
                title,
                ownerId,
                startDate: start,
                endDate: dueDate,
                status: "not_started",
                repeat,
              });
        if (saved.ok) {
          toast.success(
            t(
              isNewProject
                ? "createdNewProject"
                : target === NEW_MAIN
                  ? "createdMainTask"
                  : "createdInProject",
            ),
          );
          onClose();
        } else if (isNewProject) {
          // The project was made; only its first task failed. Keep it picked, so a
          // second tap does not make the project twice.
          setProjects((list) => [
            ...list,
            { id: inProject, name: newProjectName.trim(), team: "", tasks: [] },
          ]);
          setProjectId(inProject);
          setTarget(NEW_MAIN);
          setError(tpr(`errors.${saved.error}`));
        } else {
          setError(tpr(`errors.${saved.error}`));
        }
        return;
      }
      const fields = { title, ownerId, dueDate, priority, details, repeat };
      const result =
        options.from?.kind === "request"
          ? await acceptRequestAction(options.from.id, fields)
          : options.from?.kind === "message"
            ? await makeTaskFromMessageAction(options.from.id, fields)
            : await createTaskAction(fields);
      if (result.ok) {
        toast.success(t("created", { code: result.code ?? "" }));
        onClose();
      } else {
        setError(te(`task.${result.error}`));
      }
    });
  }

  const dateChips = [
    { label: t("today"), value: chips.today },
    { label: t("tomorrow"), value: chips.tomorrow },
    { label: t("inAWeek"), value: chips.inAWeek },
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={t("title")}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        {!managerSimple && plainTask && (projects.length > 0 || projectTeams.length > 0) && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("kind")}>
            {(["general", "project"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  if (k === "project" && !projectId) {
                    if (projects[0]) pickProject(projects[0].id);
                    else setProjectId(NEW_PROJECT);
                  }
                }}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-xl border px-2 font-semibold",
                  kind === k
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {t(`kinds.${k}`)}
              </button>
            ))}
          </div>
        )}

        {kind === "project" && (
          <div className="flex flex-col gap-3 rounded-2xl border border-ink/30 bg-ink/5 p-3">
            <Field label={t("project")}>
              <Select value={projectId} onChange={(e) => pickProject(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.team ? ` · ${p.team}` : ""}
                  </option>
                ))}
                {projectTeams.length > 0 && <option value={NEW_PROJECT}>{t("newProject")}</option>}
              </Select>
            </Field>
            {isNewProject ? (
              <>
                <Field label={t("newProjectName")}>
                  <Input
                    maxLength={200}
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder={t("newProjectPlaceholder")}
                  />
                </Field>
                {projectTeams.length > 1 && (
                  <Field label={t("newProjectTeam")}>
                    <Select
                      value={newProjectTeam}
                      onChange={(e) => setNewProjectTeam(e.target.value)}
                    >
                      {projectTeams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </>
            ) : (
              <Field label={t("addTo")}>
                <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                  {project?.tasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {t("subTaskUnder", { task: task.title })}
                    </option>
                  ))}
                  <option value={NEW_MAIN}>{t("newMainTask")}</option>
                </Select>
              </Field>
            )}
            <Field label={t("startDate")}>
              <Input
                type="date"
                required
                max={dueDate}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <p className="text-sm text-muted">
              {isNewProject
                ? t("newProjectHint")
                : target === NEW_MAIN
                  ? t("newMainHint")
                  : t("projectHint")}
            </p>
          </div>
        )}

        {managerSimple && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("entryKind")}>
            {TASK_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={entryKind === k}
                onClick={() => setEntryKind(k)}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-xl border px-2 font-semibold",
                  entryKind === k
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface hover:bg-sunken",
                )}
              >
                {t(`entryKinds.${k}`)}
              </button>
            ))}
          </div>
        )}

        {managerSimple && entryKind === "record" && (
          <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
            {recording ? (
              <div className="flex items-center gap-2">
                <AudioPlayer src={recordingUrl!} downloadHref={recordingUrl!} className="flex-1" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRecording(null)}
                  aria-label={t("removeRecording")}
                >
                  <X />
                </Button>
              </div>
            ) : recorder.recording ? (
              <div
                className="flex items-center gap-2 rounded-xl border border-red bg-red/5 px-3"
                role="status"
              >
                <span className="size-3 animate-pulse rounded-full bg-red" aria-hidden />
                <span className="font-semibold tabular-nums">
                  {clockTime(recorder.elapsed)} / {clockTime(MAX_RECORDING_SECONDS)}
                </span>
                <Button type="button" variant="secondary" onClick={() => recorder.stop(true)}>
                  <Square /> {t("stopRecording")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => recorder.stop(false)}
                  aria-label={t("cancel")}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button type="button" variant="secondary" onClick={() => void recorder.start()}>
                <Mic /> {t("startRecording")}
              </Button>
            )}
          </div>
        )}

        {!managerSimple && aiReady && kind === "general" && !options.from && (
          <SmartFillBox
            onFill={(fill) => {
              setTitle(fill.title);
              if (fill.ownerId) setOwnerId(fill.ownerId);
              if (fill.dueDate) setDueDate(fill.dueDate);
              setPriority(fill.priority);
            }}
          />
        )}
        <Field label={t("what")}>
          <Input
            autoFocus
            required
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("whatPlaceholder")}
          />
        </Field>

        {managerSimple ? (
          <Field label={t("team")}>
            <Select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              disabled={!teams.length}
            >
              {!teams.length && <option value="">…</option>}
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label={t("who")}>
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={!people}>
              {!people && <option value={ownerId}>{names.people[ownerId] ?? "…"}</option>}
              {people?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === meId
                    ? `${t("me")} (${p.name})`
                    : `${p.name} · ${names.teams[p.teamId] ?? ""}`}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {managerSimple ? (
          <Field label={t("byWhen")}>
            <Input
              type="date"
              required
              min={earliest}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 font-medium">{t("byWhen")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {dateChips.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={dueDate === chip.value}
                  onClick={() => setDueDate(chip.value)}
                  className={cn(
                    "min-h-12 rounded-xl border px-2 font-semibold",
                    dueDate === chip.value
                      ? "border-ink bg-ink text-ink-foreground"
                      : "border-line bg-surface hover:bg-sunken",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("pickDate")}
              <Input
                type="date"
                required
                min={earliest}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
            {dueDate < chips.today && (
              <p className="text-sm text-haldi" role="status">
                {t("pastDateHint")}
              </p>
            )}
          </fieldset>
        )}

        {!managerSimple && kind === "general" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 font-medium">{t("priority")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={priority === p}
                  onClick={() => setPriority(p)}
                  className={cn(
                    "min-h-11 rounded-xl border px-2 font-semibold",
                    priority === p
                      ? "border-ink bg-ink/10 text-ink"
                      : "border-line bg-surface text-muted hover:bg-sunken",
                  )}
                >
                  {tp(p)}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {!managerSimple && !(kind === "project" && (target === NEW_MAIN || isNewProject)) && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 font-medium">{t("repeat")}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {REPEATS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={repeat === r}
                  onClick={() => setRepeat(r)}
                  className={cn(
                    "min-h-11 rounded-xl border px-2 font-semibold",
                    repeat === r
                      ? "border-ink bg-ink/10 text-ink"
                      : "border-line bg-surface text-muted hover:bg-sunken",
                  )}
                >
                  {tr(r)}
                </button>
              ))}
            </div>
            {repeat !== "none" && <p className="text-sm text-muted">{t("repeatHint")}</p>}
          </fieldset>
        )}

        {!managerSimple && kind === "general" && (
          <Field label={t("details")}>
            <Textarea
              value={details}
              maxLength={5000}
              onChange={(e) => setDetails(e.target.value)}
            />
          </Field>
        )}

        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" size="lg" block disabled={pending}>
          <Plus />
          {pending ? t("creating") : t("create")}
        </Button>
      </form>
    </Sheet>
  );
}
