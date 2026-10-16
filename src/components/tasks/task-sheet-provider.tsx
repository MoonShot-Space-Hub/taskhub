"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  Suspense,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AskTeamSheet } from "./ask-team-sheet";
import { NewTaskSheet } from "./new-task-sheet";
import { TaskSheet } from "./task-sheet";

export type Names = {
  people: Record<string, string>;
  teams: Record<string, string>;
};

/** Where a new task comes from: plain, a chat message, or another team's request. */
export type NewTaskOptions = {
  ownerId?: string;
  title?: string;
  dueDate?: string;
  from?: { kind: "message"; id: string } | { kind: "request"; id: string };
};

type TaskSheetContext = {
  openTask: (taskId: string) => void;
  openNewTask: (options?: NewTaskOptions | string) => void;
  openAskTeam: () => void;
  names: Names;
  meId: string;
  askTeams: { id: string; name: string }[];
  /** Active, visible people other than me (for new chats). */
  contacts: { id: string; name: string }[];
};

const Ctx = createContext<TaskSheetContext | null>(null);

/** Lets any task row open the task panel, and any button open "Add task". */
export function TaskSheetProvider({
  names,
  meId,
  askTeams,
  contacts,
  children,
}: {
  names: Names;
  meId: string;
  askTeams: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  children: ReactNode;
}) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<NewTaskOptions | null>(null);
  const [askTeam, setAskTeam] = useState(false);

  const openTask = useCallback((id: string) => setTaskId(id), []);
  const openNewTask = useCallback(
    (options?: NewTaskOptions | string) =>
      setNewTask(typeof options === "string" ? { ownerId: options } : (options ?? {})),
    [],
  );
  const openAskTeam = useCallback(() => setAskTeam(true), []);
  const value = useMemo(
    () => ({ openTask, openNewTask, openAskTeam, names, meId, askTeams, contacts }),
    [openTask, openNewTask, openAskTeam, names, meId, askTeams, contacts],
  );

  return (
    <Ctx value={value}>
      {children}
      <Suspense fallback={null}>
        <OpenTaskFromLink onOpen={openTask} />
      </Suspense>
      {taskId && <TaskSheet key={taskId} taskId={taskId} onClose={() => setTaskId(null)} />}
      {newTask && <NewTaskSheet options={newTask} onClose={() => setNewTask(null)} />}
      {askTeam && <AskTeamSheet onClose={() => setAskTeam(false)} />}
    </Ctx>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Alerts link to ?task=<id>: open that task's panel, then tidy the address. */
function OpenTaskFromLink({ onOpen }: { onOpen: (id: string) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("task");

  useEffect(() => {
    if (!id) return;
    if (UUID.test(id)) onOpen(id);
    const rest = new URLSearchParams(params.toString());
    rest.delete("task");
    router.replace(rest.size > 0 ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [id, onOpen, params, pathname, router]);

  return null;
}

export function useTaskSheet() {
  const ctx = use(Ctx);
  if (!ctx) throw new Error("useTaskSheet must be used inside TaskSheetProvider");
  return ctx;
}
