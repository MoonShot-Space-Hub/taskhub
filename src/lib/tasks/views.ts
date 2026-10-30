/**
 * Board and Table views of the task list: columns, moving a card between columns, and
 * sorting. Pure helpers, no database access.
 */
import { addDays } from "../dates.ts";
import { doneDate, isOpen, type Priority, type TaskRow, type TaskStatus } from "./model.ts";

export const LAYOUTS = ["list", "board", "table"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** Board columns, left to right. Cancelled tasks are not on the board. */
export const BOARD_COLUMNS = [
  "not_started",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
] as const satisfies readonly TaskStatus[];

/**
 * Which status button a move from one column to another means (the same rules as the
 * buttons in the task). Null = not possible ("Not started" again, or no change).
 */
export function moveAction(
  from: TaskStatus,
  to: TaskStatus,
): "start" | "done" | "blocked" | "reopen" | "hold" | "cancel" | null {
  if (from === to) return null;
  if (to === "done") return "done";
  if (to === "blocked") return "blocked";
  if (to === "on_hold") return "hold";
  if (to === "cancelled") return "cancel";
  if (to === "in_progress") return from === "not_started" ? "start" : "reopen";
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

export function boardColumns(tasks: TaskRow[]) {
  const order: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return BOARD_COLUMNS.map((status) => ({
    status,
    tasks: tasks
      .filter((t) => t.status === status)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || order[a.priority] - order[b.priority]),
  }));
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
const VIEW_KEYS = ["view", "show", "team", "person", "layout", "label"] as const;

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
