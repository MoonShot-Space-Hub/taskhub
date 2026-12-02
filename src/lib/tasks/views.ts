/**
 * Board and Table views of the task list: columns, moving a card between columns, and
 * sorting. Pure helpers, no database access.
 */
import { addDays, istDate } from "../dates.ts";
import {
  doneDate,
  isOpen,
  isOverdue,
  type Priority,
  type TaskRow,
  type TaskStatus,
} from "./model.ts";

export const LAYOUTS = ["list", "board", "table"] as const;
export type Layout = (typeof LAYOUTS)[number];

/**
 * Board columns, left to right (owner, 2026-12-01/02): "Not started" reads "To do"
 * (just the word — `status.not_started` in messages/en.json); "Blocked" is no longer
 * its own column, folded into "On hold" (same grouping the List view's own
 * "Blocked/on hold" show-filter already uses); "Overdue" is a real column now, not
 * just a card badge. A task's column is decided in that order — done always wins,
 * then overdue (any open task past its due date, whatever its own status), then its
 * plain status — so a column never needs two tasks fighting over it. Cancelled tasks
 * are still never on the board.
 */
export type BoardColumn = "not_started" | "in_progress" | "done" | "overdue" | "on_hold";
export const BOARD_COLUMNS: readonly BoardColumn[] = [
  "not_started",
  "in_progress",
  "done",
  "overdue",
  "on_hold",
];

function columnOf(t: Pick<TaskRow, "status" | "dueDate">, today: string): BoardColumn | null {
  if (t.status === "cancelled") return null;
  if (t.status === "done") return "done";
  if (isOverdue(t, today)) return "overdue";
  if (t.status === "blocked" || t.status === "on_hold") return "on_hold";
  return t.status;
}

/**
 * Which status button dropping a card on a column means (the same rules as the
 * buttons in the task). Null = not possible: back onto "Not started", "Overdue"
 * (not a real status — a task can't be dragged into being late), or no real change.
 */
export function moveAction(
  from: TaskStatus,
  toColumn: BoardColumn,
): "start" | "done" | "reopen" | "hold" | null {
  if (toColumn === "overdue" || toColumn === "not_started") return null;
  if (toColumn === "done") return from === "done" ? null : "done";
  if (toColumn === "on_hold") return from === "on_hold" || from === "blocked" ? null : "hold";
  if (toColumn === "in_progress") {
    if (from === "in_progress") return null;
    return from === "not_started" ? "start" : "reopen";
  }
  return null;
}

/**
 * Tasks shown on the board for the "Open" chip: every open task, plus the ones finished
 * in the last 7 days so the Done column is not empty.
 */
export function boardTasks(tasks: TaskRow[], today: string): TaskRow[] {
  const since = addDays(today, -7);
  return tasks.filter((t) => isOpen(t) || (t.status === "done" && (doneDate(t) ?? "") >= since));
}

export function boardColumns(tasks: TaskRow[], today: string) {
  const order: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return BOARD_COLUMNS.map((column) => ({
    column,
    tasks: tasks
      .filter((t) => columnOf(t, today) === column)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || order[a.priority] - order[b.priority]),
  }));
}

/**
 * A project's own main task (`project_tasks`), read-only here — shown alongside the
 * Board for Employee/HOD so a person can see their whole workload in one place (owner,
 * 2026-12-02: "i want there general task and project task also on board"). Its status
 * is still only changed from the Projects tab (`StatusTag`, fixed in Version 2.84);
 * `dueDate` is its end date, falling back to its start date, or null when it has
 * neither — the Calendar's own `loadProjectTasksOf` drops undated items, but the Board
 * should not.
 */
export type BoardProjectTask = {
  id: string;
  title: string;
  projectId: string;
  project: string;
  status: TaskStatus;
  dueDate: string | null;
  updatedAt: string;
};

function projectColumnOf(t: BoardProjectTask, today: string): BoardColumn | null {
  if (t.status === "cancelled") return null;
  if (t.status === "done") return "done";
  if (isOpen(t) && t.dueDate && t.dueDate < today) return "overdue";
  if (t.status === "blocked" || t.status === "on_hold") return "on_hold";
  return t.status;
}

/**
 * Project tasks for the board: open ones, plus the ones finished in the last 7 days —
 * same grace period as `boardTasks`, read off `updatedAt` since `project_tasks` has no
 * `doneAt` column (a database trigger touches it on every change, done included).
 */
export function boardProjectTasks(tasks: BoardProjectTask[], today: string): BoardProjectTask[] {
  const since = addDays(today, -7);
  return tasks.filter(
    (t) => isOpen(t) || (t.status === "done" && istDate(new Date(t.updatedAt)) >= since),
  );
}

export function boardProjectColumns(tasks: BoardProjectTask[], today: string) {
  return BOARD_COLUMNS.map((column) => ({
    column,
    tasks: tasks
      .filter((t) => projectColumnOf(t, today) === column)
      .sort((a, b) => (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99")),
  }));
}

export const BOARD_RANGES = ["all", "today", "week", "month"] as const;
export type BoardRange = (typeof BOARD_RANGES)[number];

/**
 * The Board's Today / This week / This month filter (Employee/HOD only — owner,
 * 2026-12-02: "addd filter drop down for today, week and monthly"). "Today" is an
 * exact match (the separate Overdue column already covers anything late); "week" and
 * "month" have no lower bound, so anything already overdue still matches both — same
 * as the existing "Next 7 days" task group. A null due date (an undated project task)
 * never matches a real range, only "all".
 */
export function inBoardRange(dueDate: string | null, range: BoardRange, today: string): boolean {
  if (range === "all") return true;
  if (!dueDate) return false;
  if (range === "today") return dueDate === today;
  if (range === "week") return dueDate <= addDays(today, 7);
  return dueDate <= addDays(today, 30);
}

export const SORT_KEYS = [
  "code",
  "title",
  "owner",
  "team",
  "due",
  "priority",
  "status",
  "updated",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** Sorts a copy of the list. `names` turns owner / team ids into names for sorting. */
export function sortTasks(
  tasks: TaskRow[],
  key: SortKey,
  ascending: boolean,
  names: { people: Record<string, string>; teams: Record<string, string> },
): TaskRow[] {
  const priority: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  const status: Record<TaskStatus, number> = {
    not_started: 0,
    in_progress: 1,
    blocked: 2,
    on_hold: 3,
    done: 4,
    cancelled: 5,
  };
  const codeNo = (t: TaskRow) => Number(t.code.replace(/\D/g, "")) || 0;
  const compare = (a: TaskRow, b: TaskRow): number => {
    switch (key) {
      case "code":
        return codeNo(a) - codeNo(b);
      case "title":
        return a.title.localeCompare(b.title);
      case "owner":
        return (names.people[a.ownerId] ?? "").localeCompare(names.people[b.ownerId] ?? "");
      case "team":
        return (names.teams[a.teamId] ?? "").localeCompare(names.teams[b.teamId] ?? "");
      case "due":
        return a.dueDate.localeCompare(b.dueDate);
      case "priority":
        return priority[a.priority] - priority[b.priority];
      case "status":
        return status[a.status] - status[b.status];
      case "updated":
        return a.lastUpdateAt.localeCompare(b.lastUpdateAt);
    }
  };
  return [...tasks].sort((a, b) => {
    const c = compare(a, b) || codeNo(a) - codeNo(b);
    return ascending ? c : -c;
  });
}

/** Filters a saved view may hold (the Tasks address after "?"). */
const VIEW_KEYS = ["view", "show", "team", "person", "layout", "label", "range"] as const;

/**
 * Keeps only known filters with plain values, in a fixed order, so a saved view can
 * never carry anything else. Returns "" when nothing is left.
 */
export function cleanViewQuery(query: string): string {
  const given = new URLSearchParams(query.replace(/^\?/, ""));
  const out = new URLSearchParams();
  for (const key of VIEW_KEYS) {
    const value = given.get(key);
    if (value && /^[\w-]{1,60}$/.test(value)) out.set(key, value);
  }
  return out.toString();
}
