/**
 * Chat list merging. The open chat keeps its own list (live messages, ones being
 * sent, older pages loaded on request); when the server sends a fresh copy — after
 * the phone wakes up, or "Load earlier messages" — it is merged in: the server's
 * version of a message wins (edits, reactions, deletes), messages only the screen
 * has (still sending, or failed) stay, and everything is in time order.
 */
import { fileKind } from "./chat-files";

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

// ---------------------------------------------------------------------------
// Delivery / read receipts (WhatsApp-style ticks, 2026-12-04). One recipient's
// state against a message is read off two high-water-mark maps — conversation_
// members.last_read_at / delivered_up_to_at — the exact same server-recorded
// values the single/double/blue tick icon and the "Message info" sheet both
// show; this is the one place that turns those maps into a status, so the two
// can never drift apart.
// ---------------------------------------------------------------------------

export type ReceiptStatus = "read" | "delivered" | "none";

/** One recipient's state against one of my messages. */
export function receiptStatusOf(
  createdAt: string,
  readAt: string | null,
  deliveredAt: string | null,
): ReceiptStatus {
  if (readAt && readAt >= createdAt) return "read";
  if (deliveredAt && deliveredAt >= createdAt) return "delivered";
  return "none";
}

/**
 * The one tick to show for a whole message: blue double-tick only once every
 * other (non-observer) member has read it, grey double-tick once every one of
 * them has at least received it, single grey otherwise — WhatsApp's own rule,
 * for a personal chat's one recipient or a group's many alike.
 */
export function messageTickState(
  createdAt: string,
  others: string[],
  readAt: Record<string, string | null>,
  deliveredAt: Record<string, string | null>,
): "read" | "delivered" | "sent" | "none" {
  if (others.length === 0) return "none";
  const statuses = others.map((id) =>
    receiptStatusOf(createdAt, readAt[id] ?? null, deliveredAt[id] ?? null),
  );
  if (statuses.every((s) => s === "read")) return "read";
  if (statuses.every((s) => s !== "none")) return "delivered";
  return "sent";
}

/** The same per-recipient states, split into three lists — for "Message info". */
export function partitionReceipts(
  createdAt: string,
  others: string[],
  readAt: Record<string, string | null>,
  deliveredAt: Record<string, string | null>,
): { read: string[]; delivered: string[]; awaiting: string[] } {
  const read: string[] = [];
  const delivered: string[] = [];
  const awaiting: string[] = [];
  for (const id of others) {
    const status = receiptStatusOf(createdAt, readAt[id] ?? null, deliveredAt[id] ?? null);
    (status === "read" ? read : status === "delivered" ? delivered : awaiting).push(id);
  }
  return { read, delivered, awaiting };
}

export type PhotoGroupable = {
  id: string;
  senderId: string | null;
  body: string;
  createdAt: string;
  deleted?: boolean;
  file: { mime: string } | null;
};

/** Photos sent in the same batch land close together with no caption between them
    (the outbox puts a caption only on the first file); this is how long a gap may
    still count as "the same batch" for bundling them into one grid, like WhatsApp —
    there is no stored "sent together" id, so it is a guess, not a certainty. */
export const PHOTO_GROUP_WINDOW_MS = 30_000;

/** Runs of 2+ consecutive photos from the same sender, close together, with no
    caption in between — shown as one WhatsApp-style grid instead of stacking as
    separate bubbles. Returns the head message's id -> the whole run, and every
    other id in a run (to skip rendering those on their own). */
export function groupPhotoRuns<T extends PhotoGroupable>(
  messages: readonly T[],
): { runs: Map<string, T[]>; hidden: Set<string> } {
  const runs = new Map<string, T[]>();
  const hidden = new Set<string>();
  const isPhoto = (x: T) => !x.deleted && x.file !== null && fileKind(x.file.mime) === "image";
  let i = 0;
  while (i < messages.length) {
    const m = messages[i]!;
    if (!isPhoto(m)) {
      i++;
      continue;
    }
    const run = [m];
    let j = i + 1;
    while (j < messages.length) {
      const mm = messages[j]!;
      if (!isPhoto(mm) || mm.senderId !== m.senderId) break;
      if (mm.body) break; // its own caption: sent on its own, not part of this album
      const gap =
        new Date(mm.createdAt).getTime() - new Date(run[run.length - 1]!.createdAt).getTime();
      if (gap > PHOTO_GROUP_WINDOW_MS) break;
      run.push(mm);
      j++;
    }
    if (run.length >= 2) {
      runs.set(m.id, run);
      for (const one of run.slice(1)) hidden.add(one.id);
    }
    i = j;
  }
  return { runs, hidden };
}
