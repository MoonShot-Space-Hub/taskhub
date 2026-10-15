"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useOptimistic, useState, useTransition } from "react";
import { moveTask } from "@/app/actions/tasks";
import { Avatar, Button, displayName, priorityClass } from "@/components/ui";
import { formatDue, isOverdue } from "@/lib/dates";
import { STATUSES, type Task, type TaskStatus, type TeamMember } from "@/lib/types";
import { TaskDialog } from "./task-dialog";

type Props = {
  projectId: string;
  tasks: Task[];
  members: TeamMember[];
  currentUserId: string;
  initialTaskId: string | null;
};

type Move = { id: string; status: TaskStatus; position: number };

export function Board({ projectId, tasks, members, currentUserId, initialTaskId }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [optimisticTasks, applyMove] = useOptimistic(tasks, (state, move: Move) =>
    state.map((t) => (t.id === move.id ? { ...t, status: move.status, position: move.position } : t)),
  );

  const [editing, setEditing] = useState<Task | "new" | null>(
    () => tasks.find((t) => t.id === initialTaskId) ?? null,
  );
  const [newStatus, setNewStatus] = useState<TaskStatus>("todo");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [assigneeFilter, setAssigneeFilter] = useState("all");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const visible = optimisticTasks.filter((t) => {
    if (assigneeFilter === "all") return true;
    if (assigneeFilter === "none") return !t.assignee_id;
    return t.assignee_id === assigneeFilter;
  });

  const columns = STATUSES.map((s) => ({
    ...s,
    tasks: visible.filter((t) => t.status === s.value).sort((a, b) => a.position - b.position),
  }));

  const memberById = (id: string | null) => members.find((m) => m.user_id === id);
  const activeTask = optimisticTasks.find((t) => t.id === activeId);

  const closeDialog = useCallback(() => {
    setEditing(null);
    if (initialTaskId) router.replace(pathname, { scroll: false });
  }, [initialTaskId, pathname, router]);

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over) return;

    const task = optimisticTasks.find((t) => t.id === active.id);
    if (!task) return;

    const overId = String(over.id);
    let status: TaskStatus;
    let position: number;

    // Every task in a column (ignoring filters) so positions stay consistent.
    const columnTasks = (s: TaskStatus) =>
      optimisticTasks
        .filter((t) => t.status === s && t.id !== task.id)
        .sort((a, b) => a.position - b.position);

    if (overId.startsWith("col:")) {
      status = overId.slice(4) as TaskStatus;
      const list = columnTasks(status);
      position = (list.at(-1)?.position ?? 0) + 1000;
    } else {
      const target = optimisticTasks.find((t) => t.id === overId.slice(5));
      if (!target || target.id === task.id) return;
      status = target.status;
      const list = columnTasks(status);
      const index = list.findIndex((t) => t.id === target.id);
      const before = list[index - 1];
      position = before ? (before.position + target.position) / 2 : target.position - 1000;
    }

    if (status === task.status && position === task.position) return;

    startTransition(async () => {
      applyMove({ id: task.id, status, position });
      await moveTask(task.id, status, position);
    });
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button
          onClick={() => {
            setNewStatus("todo");
            setEditing("new");
          }}
        >
          + New task
        </Button>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted">
          Show
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-foreground"
          >
            <option value="all">Everyone</option>
            <option value={currentUserId}>My tasks</option>
            <option value="none">Unassigned</option>
            {members
              .filter((m) => m.user_id !== currentUserId)
              .map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {displayName(m.profile)}
                </option>
              ))}
          </select>
        </label>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="grid gap-4 md:grid-cols-3">
          {columns.map((col) => (
            <Column
              key={col.value}
              status={col.value}
              label={col.label}
              count={col.tasks.length}
              onAdd={() => {
                setNewStatus(col.value);
                setEditing("new");
              }}
            >
              {col.tasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  assignee={displayName(memberById(task.assignee_id)?.profile)}
                  hasAssignee={Boolean(memberById(task.assignee_id))}
                  onOpen={() => setEditing(task)}
                  dimmed={task.id === activeId}
                />
              ))}
            </Column>
          ))}
        </div>

        <DragOverlay>
          {activeTask && (
            <CardBody
              task={activeTask}
              assignee={displayName(memberById(activeTask.assignee_id)?.profile)}
              hasAssignee={Boolean(memberById(activeTask.assignee_id))}
              className="rotate-1 shadow-lg"
            />
          )}
        </DragOverlay>
      </DndContext>

      {editing && (
        <TaskDialog
          key={editing === "new" ? "new" : editing.id}
          projectId={projectId}
          task={editing === "new" ? null : editing}
          defaultStatus={newStatus}
          members={members}
          onClose={closeDialog}
        />
      )}
    </>
  );
}

function Column({
  status,
  label,
  count,
  onAdd,
  children,
}: {
  status: TaskStatus;
  label: string;
  count: number;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}` });

  return (
    <section
      ref={setNodeRef}
      className={`flex min-h-48 flex-col rounded-xl border bg-surface-muted/60 p-3 transition ${
        isOver ? "border-accent" : "border-border"
      }`}
    >
      <header className="mb-3 flex items-center justify-between px-1">
        <h2 className="text-sm font-semibold">
          {label} <span className="ml-1 font-normal tabular-nums text-muted">{count}</span>
        </h2>
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add task to ${label}`}
          className="rounded-md px-2 text-lg leading-none text-muted hover:bg-surface hover:text-foreground"
        >
          +
        </button>
      </header>
      <div className="flex flex-1 flex-col gap-2">{children}</div>
    </section>
  );
}

function TaskCard({
  task,
  assignee,
  hasAssignee,
  onOpen,
  dimmed,
}: {
  task: Task;
  assignee: string;
  hasAssignee: boolean;
  onOpen: () => void;
  dimmed: boolean;
}) {
  const drag = useDraggable({ id: task.id });
  const drop = useDroppable({ id: `card:${task.id}` });

  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      {...drag.listeners}
      {...drag.attributes}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
        else drag.listeners?.onKeyDown?.(e);
      }}
      className={`cursor-grab touch-manipulation rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${
        dimmed ? "opacity-40" : ""
      } ${drop.isOver && !dimmed ? "ring-2 ring-accent/40" : ""}`}
    >
      <CardBody task={task} assignee={assignee} hasAssignee={hasAssignee} />
    </div>
  );
}

function CardBody({
  task,
  assignee,
  hasAssignee,
  className = "",
}: {
  task: Task;
  assignee: string;
  hasAssignee: boolean;
  className?: string;
}) {
  const late = isOverdue(task);

  return (
    <article className={`rounded-lg border border-border bg-surface p-3 ${className}`}>
      <p className={`text-sm font-medium ${task.status === "done" ? "text-muted line-through" : ""}`}>
        {task.title}
      </p>
      <div className="mt-2.5 flex items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-xs capitalize ${priorityClass[task.priority]}`}>
          {task.priority}
        </span>
        {task.due_date && (
          <span className={`text-xs ${late ? "font-medium text-danger" : "text-muted"}`}>
            {late ? "Overdue · " : ""}
            {formatDue(task.due_date)}
          </span>
        )}
        <span className="ml-auto">
          {hasAssignee ? (
            <Avatar name={assignee} size="sm" />
          ) : (
            <span className="text-xs text-muted">Unassigned</span>
          )}
        </span>
      </div>
    </article>
  );
}
