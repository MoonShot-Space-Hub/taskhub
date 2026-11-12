"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  saveProjectAction,
  saveProjectTaskAction,
  saveSubTaskAction,
  setProjectStatusAction,
} from "@/app/(app)/tasks/projects/actions";
import { useWorkCalendar } from "@/components/work-calendar-provider";
import { workingDaysInclusive } from "@/lib/projects";
import { cn } from "@/lib/utils";
import type { Project, ProjectStatus, ProjectTask, SubTask } from "@/server/projects";
import type { FormState } from "./project-forms";
import { STATUS_ORDER, STATUS_TONE } from "./status-tag";

type Team = { id: string; name: string }[];
type Saver = () => Promise<{ ok: boolean; error?: string }>;

const cell = "border-b border-r border-line px-1.5 py-1 align-top";
const input =
  "w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-base hover:border-line lg:text-sm focus:border-ink focus:bg-surface focus:outline-none disabled:opacity-60";

/** Saves a change and tells the person if it failed (the page refreshes by itself). */
function useSaver() {
  const t = useTranslations("projects");
  const [pending, startTransition] = useTransition();
  const save = (fn: Saver) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) toast.error(t(`errors.${result.error ?? "generic"}`));
    });
  return { pending, save };
}

/** A text cell: type, then leave the cell (or press Enter) to save. */
function TextCell({
  value,
  label,
  canEdit,
  onSave,
  bold = false,
}: {
  value: string;
  label: string;
  canEdit: boolean;
  onSave: (v: string) => Saver;
  bold?: boolean;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const { pending, save } = useSaver();
  // The server sent a new value (someone else changed it): show it.
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  if (!canEdit)
    return (
      <span className={cn("block px-1.5 py-1 text-sm", bold && "font-semibold")}>{value}</span>
    );
  return (
    <input
      aria-label={label}
      value={text}
      disabled={pending}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setText(value);
      }}
      onBlur={() => {
        const v = text.trim();
        if (!v) return setText(value);
        if (v !== value) save(onSave(v));
      }}
      className={cn(input, bold && "font-semibold")}
    />
  );
}

function DateCell({
  value,
  label,
  canEdit,
  min,
  onSave,
}: {
  value: string | null;
  label: string;
  canEdit: boolean;
  min?: string | null;
  onSave: (v: string) => Saver;
}) {
  const { pending, save } = useSaver();
  if (!canEdit)
    return <span className="block px-1.5 py-1 text-sm whitespace-nowrap">{value ?? "—"}</span>;
  return (
    <input
      type="date"
      aria-label={label}
      defaultValue={value ?? ""}
      key={value ?? ""}
      min={min ?? undefined}
      disabled={pending}
      onChange={(e) => {
        if (e.target.value && e.target.value !== value) save(onSave(e.target.value));
      }}
      className={cn(input, "w-[7.75rem]")}
    />
  );
}

function SelectCell({
  value,
  label,
  canEdit,
  options,
  onSave,
  tone,
}: {
  value: string;
  label: string;
  canEdit: boolean;
  options: { value: string; label: string }[];
  onSave: (v: string) => Saver;
  tone?: string;
}) {
  const { pending, save } = useSaver();
  const shown = options.find((o) => o.value === value)?.label ?? "—";
  if (!canEdit) {
    return (
      <span
        className={cn(
          "m-1 inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
          tone,
        )}
      >
        {shown}
      </span>
    );
  }
  return (
    <select
      aria-label={label}
      value={value}
      disabled={pending}
      onChange={(e) => save(onSave(e.target.value))}
      className={cn(input, "cursor-pointer font-semibold", tone && cn("rounded-full border", tone))}
    >
      {!options.some((o) => o.value === value) && <option value="">—</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/**
 * Projects as a sheet, like the team's Excel: SR NO · PROJECT · TASKS · SUB TASKS ·
 * DONE BY · SD · ED · NOD · STATUS. The AI Automation team edits any cell in place;
 * everyone else reads.
 */
export function ProjectsTable({
  projects,
  canEdit,
  team,
  names,
  today,
  onForm,
}: {
  projects: Project[];
  canEdit: boolean;
  team: Team;
  names: Record<string, string>;
  today: string;
  onForm: (f: FormState) => void;
}) {
  const t = useTranslations("projects");
  const ts = useTranslations("status");
  const calendar = useWorkCalendar();
  const statusOptions = STATUS_ORDER.map((s) => ({ value: s, label: ts(s) }));
  // Sub tasks are real tasks: once started they can't go back to "Not started".
  const subStatusOptions = statusOptions.filter((o) => o.value !== "not_started");
  const people = team.map((p) => ({ value: p.id, label: p.name }));

  const saveProject =
    (p: Project, change: Partial<Project>): Saver =>
    () =>
      saveProjectAction({
        id: p.id,
        name: change.name ?? p.name,
        details: p.details,
        ownerId: change.ownerId !== undefined ? change.ownerId : p.ownerId,
        status: p.status,
        startDate: p.startDate,
        endDate: p.endDate,
      });
  const saveTask =
    (projectId: string, x: ProjectTask, change: Partial<ProjectTask>): Saver =>
    () =>
      saveProjectTaskAction({
        id: x.id,
        projectId,
        title: change.title ?? x.title,
        ownerId: change.ownerId !== undefined ? change.ownerId : x.ownerId,
        status: change.status ?? x.status,
        startDate: x.startDate,
        endDate: x.endDate,
      });
  const saveSub =
    (taskId: string, s: SubTask, change: Partial<SubTask>): Saver =>
    () =>
      saveSubTaskAction({
        id: s.id,
        projectTaskId: taskId,
        title: change.title ?? s.title,
        ownerId: change.ownerId ?? s.ownerId,
        startDate: change.startDate ?? s.startDate ?? s.endDate,
        endDate: change.endDate ?? s.endDate,
        status: s.status,
      });

  const header = [
    t("col.sr"),
    t("col.project"),
    t("col.task"),
    t("col.subTask"),
    t("col.doneBy"),
    t("col.sd"),
    t("col.ed"),
    t("col.nod"),
    t("col.status"),
  ];

  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[920px] border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-ink text-ink-foreground">
          <tr>
            {header.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-r border-ink/40 px-2 py-2 text-left text-xs font-bold tracking-wide uppercase"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const taskRows = p.tasks.length ? p.tasks : [null];
            const span = taskRows.reduce(
              (n, x) => n + (x ? Math.max(1, x.subTasks.length) + (canEdit ? 1 : 0) : 1),
              0,
            );
            let first = true;
            return taskRows.flatMap((x) => {
              const subRows: (SubTask | null)[] = x && x.subTasks.length ? x.subTasks : [null];
              const rows = subRows.map((s, si) => {
                const projectCells = first ? (
                  <>
                    <td
                      rowSpan={span}
                      className={cn(cell, "bg-ink/[0.06] text-center font-bold text-ink")}
                    >
                      {p.srNo}
                    </td>
                    <td rowSpan={span} className={cn(cell, "min-w-[8.5rem] bg-ink/[0.06]")}>
                      <TextCell
                        value={p.name}
                        label={t("col.project")}
                        canEdit={canEdit}
                        bold
                        onSave={(v) => saveProject(p, { name: v })}
                      />
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onForm({ mode: "task", projectId: p.id })}
                          className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-ink hover:bg-ink/10 pointer-coarse:min-h-11"
                        >
                          <Plus className="size-3.5" aria-hidden /> {t("addTask")}
                        </button>
                      )}
                    </td>
                  </>
                ) : null;
                first = false;
                const taskCell =
                  si === 0 ? (
                    <td
                      rowSpan={Math.max(1, subRows.length) + (x && canEdit ? 1 : 0)}
                      className={cn(cell, "min-w-[8.5rem] bg-sunken/50")}
                    >
                      {x ? (
                        <>
                          <TextCell
                            value={x.title}
                            label={t("col.task")}
                            canEdit={canEdit}
                            onSave={(v) => saveTask(p.id, x, { title: v })}
                          />
                          <span className="block px-1.5 text-xs text-muted">
                            {x.ownerId ? names[x.ownerId] : ""}
                          </span>
                        </>
                      ) : (
                        <span className="block px-1.5 py-1 text-xs text-muted">{t("noTasks")}</span>
                      )}
                    </td>
                  ) : null;
                const late =
                  s && s.status !== "done" && s.status !== "cancelled" && s.endDate < today;
                return (
                  <tr
                    key={`${p.id}-${x?.id ?? "none"}-${s?.id ?? si}`}
                    className="hover:bg-sunken/40"
                  >
                    {projectCells}
                    {taskCell}
                    {s ? (
                      <>
                        <td className={cn(cell, "min-w-[12rem]")}>
                          <TextCell
                            value={s.title}
                            label={t("col.subTask")}
                            canEdit={canEdit}
                            onSave={(v) => saveSub(x!.id, s, { title: v })}
                          />
                        </td>
                        <td className={cn(cell, "min-w-[7.5rem]")}>
                          <SelectCell
                            value={s.ownerId}
                            label={t("col.doneBy")}
                            canEdit={canEdit}
                            options={people}
                            onSave={(v) => saveSub(x!.id, s, { ownerId: v })}
                          />
                        </td>
                        <td className={cell}>
                          <DateCell
                            value={s.startDate}
                            label={t("col.sd")}
                            canEdit={canEdit}
                            onSave={(v) =>
                              saveSub(x!.id, s, {
                                startDate: v,
                                endDate: s.endDate < v ? v : s.endDate,
                              })
                            }
                          />
                        </td>
                        <td className={cn(cell, late && "bg-red/10")}>
                          <DateCell
                            value={s.endDate}
                            label={t("col.ed")}
                            canEdit={canEdit}
                            min={s.startDate}
                            onSave={(v) => saveSub(x!.id, s, { endDate: v })}
                          />
                          {late && (
                            <span className="block px-1.5 text-xs font-bold text-red">
                              {t("late")}
                            </span>
                          )}
                        </td>
                        <td className={cn(cell, "text-center tabular-nums")}>
                          {workingDaysInclusive(s.startDate, s.endDate, calendar) ?? "—"}
                        </td>
                        <td className={cn(cell, "min-w-[8rem]")}>
                          <SelectCell
                            value={s.status}
                            label={t("col.status")}
                            canEdit={canEdit}
                            options={s.status === "not_started" ? statusOptions : subStatusOptions}
                            tone={STATUS_TONE[s.status]}
                            onSave={(v) => () =>
                              setProjectStatusAction(
                                "sub",
                                s.id,
                                v as ProjectStatus,
                                v === "blocked" ? (window.prompt(t("whatBlocks")) ?? "") : "",
                              )
                            }
                          />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={cn(cell, "text-xs text-muted")} colSpan={5}>
                          {x ? t("noSubTasks") : ""}
                        </td>
                        <td className={cell}>
                          {x && (
                            <SelectCell
                              value={x.status}
                              label={t("col.status")}
                              canEdit={canEdit}
                              options={statusOptions}
                              tone={STATUS_TONE[x.status]}
                              onSave={(v) => () =>
                                setProjectStatusAction("task", x.id, v as ProjectStatus)
                              }
                            />
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              });
              // "+ sub task" row under each task (AI Automation team).
              if (x && canEdit) {
                rows.push(
                  <tr key={`${x.id}-add`}>
                    <td colSpan={6} className={cn(cell, "py-0.5")}>
                      <button
                        type="button"
                        onClick={() => onForm({ mode: "sub", projectTaskId: x.id })}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-green hover:bg-green/10 pointer-coarse:min-h-11"
                      >
                        <Plus className="size-3.5" aria-hidden /> {t("addSubTask")}
                      </button>
                    </td>
                  </tr>,
                );
              }
              return rows;
            });
          })}
        </tbody>
      </table>
    </div>
  );
}
