"use client";

import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { NewTaskSheet } from "./new-task-sheet";
import { TaskSheet } from "./task-sheet";

export type Names = {
  people: Record<string, string>;
  teams: Record<string, string>;
};

type TaskSheetContext = {
  openTask: (taskId: string) => void;
  openNewTask: (ownerId?: string) => void;
  names: Names;
  meId: string;
};

const Ctx = createContext<TaskSheetContext | null>(null);

/** Lets any task row open the task panel, and any button open "Add task". */
export function TaskSheetProvider({
  names,
  meId,
  children,
}: {
  names: Names;
  meId: string;
  children: ReactNode;
}) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [newFor, setNewFor] = useState<string | null>(null);

  const openTask = useCallback((id: string) => setTaskId(id), []);
  const openNewTask = useCallback((ownerId?: string) => setNewFor(ownerId ?? meId), [meId]);
  const value = useMemo(
    () => ({ openTask, openNewTask, names, meId }),
    [openTask, openNewTask, names, meId],
  );

  return (
    <Ctx value={value}>
      {children}
      {taskId && <TaskSheet key={taskId} taskId={taskId} onClose={() => setTaskId(null)} />}
      {newFor && <NewTaskSheet defaultOwnerId={newFor} onClose={() => setNewFor(null)} />}
    </Ctx>
  );
}

export function useTaskSheet() {
  const ctx = use(Ctx);
  if (!ctx) throw new Error("useTaskSheet must be used inside TaskSheetProvider");
  return ctx;
}
