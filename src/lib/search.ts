/** Search (Ctrl + K): small helpers shared by the server search and its tests. */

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
