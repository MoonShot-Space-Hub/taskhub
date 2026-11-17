/**
 * Chat list merging. The open chat keeps its own list (live messages, ones being
 * sent, older pages loaded on request); when the server sends a fresh copy — after
 * the phone wakes up, or "Load earlier messages" — it is merged in: the server's
 * version of a message wins (edits, reactions, deletes), messages only the screen
 * has (still sending, or failed) stay, and everything is in time order.
 */
export type Mergeable = { id: string; createdAt: string };

export function mergeMessages<T extends Mergeable>(current: T[], incoming: T[]): T[] {
  const byId = new Map<string, T>();
  for (const m of current) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return sortMessages([...byId.values()]);
}

/** Oldest first; same time keeps its id order so the list never jumps around. */
export function sortMessages<T extends Mergeable>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt),
  );
}

/** Did a fetch bring a message from someone else that is not on screen yet? */
export function hasNewFromOthers(
  current: { id: string }[],
  incoming: { id: string; senderId: string | null }[],
  meId: string,
): boolean {
  const seen = new Set(current.map((m) => m.id));
  return incoming.some((m) => !seen.has(m.id) && m.senderId !== null && m.senderId !== meId);
}
