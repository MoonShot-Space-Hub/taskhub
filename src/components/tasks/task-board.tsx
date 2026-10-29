"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type DragEvent } from "react";
import { toast } from "sonner";
import { changeStatusAction } from "@/app/(app)/tasks/actions";
import type { TaskRow, TaskStatus } from "@/lib/tasks/model";
import { boardColumns, moveAction } from "@/lib/tasks/views";
import { cn } from "@/lib/utils";
import { TaskItem } from "./task-list";

/**
 * Board: one column per status. Drag a card to another column to change its status
 * (computer); on a phone, tap the card and use the buttons in the task. A move follows
 * the same rules as those buttons, so "Blocked" asks for the reason and the server
 * still decides who may do what.
 */
export function TaskBoard({ tasks }: { tasks: TaskRow[] }) {
  const t = useTranslations("taskList");
  const ts = useTranslations("status");
  const te = useTranslations("errors");
  const tsh = useTranslations("taskSheet");
  // Moves shown at once, before the server answers (id → new status).
  const [moved, setMoved] = useState<Record<string, TaskStatus>>({});
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [, startTransition] = useTransition();

  const shown = tasks.map((task) => (moved[task.id] ? { ...task, status: moved[task.id]! } : task));
  const columns = boardColumns(shown);

  const move = (taskId: string, to: TaskStatus) => {
    const task = shown.find((x) => x.id === taskId);
    if (!task) return;
    const action = moveAction(task.status, to);
    if (!action) {
      if (task.status !== to) toast.error(t("cannotMove"));
      return;
    }
    let blocker = "";
    if (action === "blocked") {
      blocker = window.prompt(tsh("blockerQuestion"))?.trim() ?? "";
      if (!blocker) return;
    }
    setMoved((m) => ({ ...m, [taskId]: to }));
    startTransition(async () => {
      const result = await changeStatusAction(taskId, action, blocker);
      if (!result.ok) toast.error(te(`task.${result.error ?? "generic"}`));
      // Either way the page data now has the real status.
      setMoved((m) => {
        const next = { ...m };
        delete next[taskId];
        return next;
      });
    });
  };

  const onDrop = (to: TaskStatus) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) move(id, to);
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
      <p className="mb-3 hidden text-sm text-muted lg:block">{t("boardHint")}</p>
      <div className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-3">
        {columns.map(({ status, tasks: list }) => (
          <section
            key={status}
            aria-labelledby={`col-${status}`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOver(status);
            }}
            onDragLeave={() => setOver((o) => (o === status ? null : o))}
            onDrop={onDrop(status)}
            className={cn(
              "flex min-h-40 flex-col gap-2 rounded-2xl border-2 bg-sunken/60 p-2",
              over === status ? "border-dashed border-ink bg-ink/5" : "border-transparent",
            )}
          >
            <h2
              id={`col-${status}`}
              className="flex items-center gap-2 px-1 pt-1 text-sm font-bold tracking-wide uppercase"
            >
              {ts(status)}
              <span className="rounded-full bg-surface px-2 py-0.5 text-xs text-muted tabular-nums">
                {list.length}
              </span>
            </h2>
            {list.length === 0 && (
              <p className="px-1 py-4 text-center text-sm text-muted">{t("columnEmpty")}</p>
            )}
            <ul className="flex flex-col gap-2">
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
                  <TaskItem task={task} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
