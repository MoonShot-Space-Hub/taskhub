"use client";

/**
 * Pieces of a meeting recording kept on the phone (IndexedDB) until the server has
 * them. Saved every 10 seconds while recording, so a dead battery, a closed app or no
 * signal loses at most ~10 seconds; whatever is left is uploaded next time the app opens.
 */

export type StoredPiece = {
  key: string; // `${recordingId}:${partNo}`
  recordingId: string;
  partNo: number;
  mime: string;
  startedAt: number;
  seconds: number;
  blob: Blob;
  /** True once the piece has stopped recording (ready to upload). */
  complete: boolean;
  /** Set when this was the last piece: the recording is finished after it uploads. */
  last?: boolean;
  title?: string | null;
};

const DB_NAME = "mv-recordings";
const STORE = "pieces";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Writes go one after another, in the order they were asked for: a "piece so far"
// save can never land after (and overwrite) the "piece finished" save.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

export const savePiece = (piece: StoredPiece) =>
  inOrder(() => run("readwrite", (s) => s.put(piece)));
export const removePiece = (key: string) => inOrder(() => run("readwrite", (s) => s.delete(key)));
export const allPieces = () =>
  run<StoredPiece[]>("readonly", (s) => s.getAll() as IDBRequest<StoredPiece[]>).then((list) =>
    list.sort((a, b) => a.startedAt - b.startedAt),
  );
