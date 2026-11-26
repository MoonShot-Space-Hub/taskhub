/** Search everything: small helpers shared by the server search and its tests. */

/** Shortest text worth searching for. */
export const MIN_QUERY = 2;

/** The query, tidied: trimmed, inner spaces squeezed, at most 80 characters. */
export function cleanQuery(q: string): string {
  return q.trim().replace(/\s+/g, " ").slice(0, 80);
}

/** For SQL "ilike": % and _ match literally, the text is found anywhere. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** "T-42", "t42" or "T-00042" → "T-00042"; anything else → null. */
export function taskCodeOf(q: string): string | null {
  const m = /^t-?0*(\d{1,6})$/i.exec(q.trim());
  return m ? `T-${m[1]!.padStart(5, "0")}` : null;
}

/** What a result is. Sub tasks are tasks that hang under a project task. */
export const HIT_KINDS = [
  "task",
  "subtask",
  "project",
  "projectTask",
  "person",
  "chat",
  "message",
  "doc",
  "sop",
  "note",
  "trackerItem",
  "tool",
] as const;
export type HitKind = (typeof HIT_KINDS)[number];

/** Filter buttons in the search box, and which kinds each one shows. */
export const SEARCH_FILTERS = {
  all: HIT_KINDS,
  tasks: ["task", "subtask"],
  projects: ["project", "projectTask", "subtask"],
  chats: ["chat", "message"],
  people: ["person"],
  docs: ["doc", "sop"],
  notes: ["note"],
  trackers: ["trackerItem"],
  tools: ["tool"],
} as const satisfies Record<string, readonly HitKind[]>;
export type SearchFilter = keyof typeof SEARCH_FILTERS;

export function isSearchFilter(value: unknown): value is SearchFilter {
  return typeof value === "string" && Object.hasOwn(SEARCH_FILTERS, value);
}

/** Results per kind: a few of each for "All", many when one filter is picked. */
export function perKind(filter: SearchFilter): number {
  return filter === "all" ? 5 : 25;
}
