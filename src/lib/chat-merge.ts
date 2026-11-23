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

/**
 * After a long time away the newest page can skip messages: a full page that shares no
 * message with the screen and starts after the newest one on screen. Then the screen
 * shows that page and "Load earlier messages" fills in, instead of a silent hole.
 */
export function hasGap(current: Mergeable[], incoming: Mergeable[], pageSize: number): boolean {
  if (incoming.length < pageSize) return false;
  const real = current.filter((m) => !m.id.startsWith("tmp-"));
  if (real.length === 0) return false;
  const seen = new Set(real.map((m) => m.id));
  if (incoming.some((m) => seen.has(m.id))) return false;
  const newestOnScreen = real.reduce((a, b) => (a.createdAt > b.createdAt ? a : b)).createdAt;
  const oldestIncoming = incoming.reduce((a, b) => (a.createdAt < b.createdAt ? a : b)).createdAt;
  return oldestIncoming > newestOnScreen;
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

export type Echoable = Mergeable & {
  senderId: string | null;
  body: string;
  replyTo?: string | null;
};

/**
 * My own message can come back (live update or poll) with its real id before the send
 * itself has answered. Then the screen would show it twice: the "tmp-…" copy and the
 * real one. Each new message of mine takes the place of the oldest "tmp-…" copy with
 * the same words (and reply), so it shows once.
 */
export function dropEchoedTemps<T extends Echoable>(
  current: T[],
  incoming: Echoable[],
  meId: string,
): T[] {
  const onScreen = new Set(current.map((m) => m.id));
  const newMine = incoming.filter(
    (m) => !onScreen.has(m.id) && m.senderId === meId && !m.id.startsWith("tmp-"),
  );
  if (newMine.length === 0) return current;
  const dropped = new Set<string>();
  for (const real of newMine) {
    const twin = current.find(
      (m) =>
        m.id.startsWith("tmp-") &&
        !dropped.has(m.id) &&
        m.body === real.body &&
        (m.replyTo ?? null) === (real.replyTo ?? null),
    );
    if (twin) dropped.add(twin.id);
  }
  return dropped.size ? current.filter((m) => !dropped.has(m.id)) : current;
}
