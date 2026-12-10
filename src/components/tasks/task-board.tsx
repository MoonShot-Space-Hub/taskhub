"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type DragEvent } from "react";
import { toast } from "sonner";
import { changeStatusAction } from "@/app/(app)/tasks/actions";
import type { TaskRow, TaskStatus } from "@/lib/tasks/model";
import {
  boardColumns,
  boardProjectColumns,
  moveAction,
  type BoardColumn,
  type BoardProjectTask,
} from "@/lib/tasks/views";
import { cn } from "@/lib/utils";
import { ProjectTaskCard } from "./project-task-card";
import { TaskItem } from "./task-list";

/** Pastel colours per column (Royal Navy theme, owner, 2026-12-10) — a soft diagonal
 * gradient (the column's own bg → header tokens, "3D curved pastel columns"), the
 * same header shade as a flat strip, a curved decorative wave built from the same
 * header tone, and an accent for the count badge. */
const COLUMN_TONE: Record<
  BoardColumn,
  { bg: string; header: string; accent: string; wave: string }
> = {
  not_started: {
    bg: "bg-[linear-gradient(165deg,var(--status-bg-todo)_0%,var(--status-header-todo)_100%)]",
    header: "bg-status-header-todo",
    accent: "text-status-accent-todo",
    wave: "bg-[radial-gradient(120%_70%_at_20%_120%,var(--status-header-todo)_0%,transparent_60%)]",
  },
  in_progress: {
    bg: "bg-[linear-gradient(165deg,var(--status-bg-progress)_0%,var(--status-header-progress)_100%)]",
    header: "bg-status-header-progress",
    accent: "text-status-accent-progress",
    wave: "bg-[radial-gradient(120%_70%_at_20%_120%,var(--status-header-progress)_0%,transparent_60%)]",
  },
  done: {
    bg: "bg-[linear-gradient(165deg,var(--status-bg-done)_0%,var(--status-header-done)_100%)]",
    header: "bg-status-header-done",
    accent: "text-status-accent-done",
    wave: "bg-[radial-gradient(120%_70%_at_20%_120%,var(--status-header-done)_0%,transparent_60%)]",
  },
  overdue: {
    bg: "bg-[linear-gradient(165deg,var(--status-bg-overdue)_0%,var(--status-header-overdue)_100%)]",
    header: "bg-status-header-overdue",
    accent: "text-status-accent-overdue",
    wave: "bg-[radial-gradient(120%_70%_at_20%_120%,var(--status-header-overdue)_0%,transparent_60%)]",
  },
  on_hold: {
    bg: "bg-[linear-gradient(165deg,var(--status-bg-hold)_0%,var(--status-header-hold)_100%)]",
    header: "bg-status-header-hold",
    accent: "text-status-accent-hold",
    wave: "bg-[radial-gradient(120%_70%_at_20%_120%,var(--status-header-hold)_0%,transparent_60%)]",
  },
};

/**
 * Board: one column per bucket (To do / In progress / Done / Overdue / On hold —
 * owner, 2026-12-01/02). Drag a card to another column to change its status
 * (computer); on a phone, tap the card and use the buttons in the task. "Overdue"
 * isn't a real status, just any open task past its due date, so it isn't a drop
 * target — drag it into a real column to change what it's doing instead. "Blocked"
 * and "On hold" share one column now; dropping there always sets "On hold", no
 * reason needed (that's still asked for from the task's own "Blocked" button). A
 * move follows the same server rules as those buttons either way.
 */
export function TaskBoard({
  tasks,
  today,
  showOwner = true,
  projectTasks,
}: {
  tasks: TaskRow[];
  today: string;
  /** The Manager's own board cards drop the little avatar + owner name (owner,
   * 2026-12-01: "no need there"). */
  showOwner?: boolean;
  /** The viewer's own project tasks, shown read-only alongside each column
   * (Employee/HOD only — owner, 2026-12-02: "project task also on board"). */
  projectTasks?: BoardProjectTask[];
}) {
  const t = useTranslations("taskList");
  const ts = useTranslations("status");
  const te = useTranslations("errors");
  // Moves shown at once, before the server answers (id → new status).
  const [moved, setMoved] = useState<Record<string, TaskStatus>>({});
  const [over, setOver] = useState<BoardColumn | null>(null);
  const [, startTransition] = useTransition();

  const shown = tasks.map((task) => (moved[task.id] ? { ...task, status: moved[task.id]! } : task));
  const columns = boardColumns(shown, today);
  const projectColumns = projectTasks ? boardProjectColumns(projectTasks, today) : null;

  const move = (taskId: string, toColumn: BoardColumn) => {
    const task = shown.find((x) => x.id === taskId);
    if (!task) return;
    const action = moveAction(task.status, toColumn);
    if (!action) {
      toast.error(t("cannotMove"));
      return;
    }
    const to = action === "done" ? "done" : action === "hold" ? "on_hold" : "in_progress";
    setMoved((m) => ({ ...m, [taskId]: to }));
    startTransition(async () => {
      const result = await changeStatusAction(taskId, action, "");
      if (!result.ok) toast.error(te(`task.${result.error ?? "generic"}`));
      // Either way the page data now has the real status.
      setMoved((m) => {
        const next = { ...m };
        delete next[taskId];
        return next;
      });
    });
  };

  const onDrop = (column: BoardColumn) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) move(id, column);
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
      <p className="mb-3 hidden text-sm text-muted lg:block">{t("boardHint")}</p>
      <div className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-3">
        {columns.map(({ column, tasks: list }) => {
          const projectList = projectColumns?.find((c) => c.column === column)?.tasks ?? [];
          const tone = COLUMN_TONE[column];
          return (
            <section
              key={column}
              aria-labelledby={`col-${column}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOver(column);
              }}
              onDragLeave={() => setOver((o) => (o === column ? null : o))}
              onDrop={onDrop(column)}
              className={cn(
                "relative flex min-h-40 flex-col gap-2 overflow-hidden rounded-2xl border-2 p-2",
                "shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_3px_10px_rgba(30,58,138,0.08)]",
                tone.bg,
                over === column ? "border-dashed border-ink" : "border-transparent",
              )}
            >
              {/* A curved wave accent, tucked behind the cards — decorative only. */}
              <div
                aria-hidden
                className={cn("pointer-events-none absolute inset-0 z-0", tone.wave)}
              />
              <h2
                id={`col-${column}`}
                className={cn(
                  "relative z-10 -m-2 mb-0 flex items-center gap-2 rounded-t-2xl px-3 py-2 text-sm font-bold tracking-wide uppercase",
                  tone.header,
                )}
              >
                {ts(column)}
                <span
                  className={cn(
                    "rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums",
                    tone.accent,
                  )}
                >
                  {list.length + projectList.length}
                </span>
              </h2>
              {list.length === 0 && projectList.length === 0 && (
                <p className="relative z-10 px-1 py-4 text-center text-sm text-muted">
                  {t("columnEmpty")}
                </p>
              )}
              <ul className="relative z-10 flex flex-col gap-2">
                {list.map((task) => (
                  <li
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setOver(null)}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <TaskItem task={task} showOwner={showOwner} />
                  </li>
                ))}
                {projectList.map((task) => (
                  <li key={`project-${task.id}`}>
                    <ProjectTaskCard task={task} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
