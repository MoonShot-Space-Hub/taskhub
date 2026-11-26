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
import { MeetingSheet } from "@/components/planner/meeting-sheet";
import { ReminderSheet, type ReminderOptions } from "@/components/planner/reminder-sheet";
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
  openReminder: (options?: ReminderOptions) => void;
  openMeeting: () => void;
  names: Names;
  meId: string;
  askTeams: { id: string; name: string }[];
  /** Active, visible people other than me (for new chats). */
  contacts: { id: string; name: string }[];
  /** AI is set up (ANTHROPIC_API_KEY on the server): show AI helpers. */
  aiReady: boolean;
  /** The Manager gets a simplified, team-based "Assign a task" form (owner, 2026-11-26). */
  isManager: boolean;
};

const Ctx = createContext<TaskSheetContext | null>(null);

/** Lets any task row open the task panel, and any button open "Add task". */
export function TaskSheetProvider({
  names,
  meId,
  askTeams,
  contacts,
  aiReady = false,
  isManager = false,
  children,
}: {
  names: Names;
  meId: string;
  askTeams: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  aiReady?: boolean;
  isManager?: boolean;
  children: ReactNode;
}) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<NewTaskOptions | null>(null);
  const [askTeam, setAskTeam] = useState(false);
  const [reminder, setReminder] = useState<ReminderOptions | null>(null);
  const [meeting, setMeeting] = useState(false);

  const openTask = useCallback((id: string) => setTaskId(id), []);
  const openNewTask = useCallback(
    (options?: NewTaskOptions | string) =>
      setNewTask(typeof options === "string" ? { ownerId: options } : (options ?? {})),
    [],
  );
  const openAskTeam = useCallback(() => setAskTeam(true), []);

  // Ctrl + Z (owner, 2026-10-30) or Alt + T opens "Add task". Ctrl + Z only when not
  // typing in a box, so undo still works while writing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const el = e.target as HTMLElement | null;
      const typing =
        !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      const ctrlZ = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "z";
      const altT = e.altKey && !e.ctrlKey && !e.metaKey && key === "t";
      if ((ctrlZ && !typing) || altT) {
        e.preventDefault();
        setNewTask({});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const openReminder = useCallback((options?: ReminderOptions) => setReminder(options ?? {}), []);
  const openMeeting = useCallback(() => setMeeting(true), []);
  const value = useMemo(
    () => ({
      openTask,
      openNewTask,
      openAskTeam,
      openReminder,
      openMeeting,
      names,
      meId,
      askTeams,
      contacts,
      aiReady,
      isManager,
    }),
    [
      openTask,
      openNewTask,
      openAskTeam,
      openReminder,
      openMeeting,
      names,
      meId,
      askTeams,
      contacts,
      aiReady,
      isManager,
    ],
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
      {reminder && <ReminderSheet options={reminder} onClose={() => setReminder(null)} />}
      {meeting && <MeetingSheet onClose={() => setMeeting(false)} />}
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
