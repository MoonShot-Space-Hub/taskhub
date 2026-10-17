/** My Notes limits, shared by server and browser. */

/** Photos, PDFs and recordings in a note: up to 25 MB each. */
export const MAX_NOTE_FILE_BYTES = 25 * 1024 * 1024;

/** Recordings stop by themselves after 30 minutes. */
export const MAX_RECORDING_SECONDS = 30 * 60;

/** "4:05" or "1:02:09" for a recording length. */
export function clockTime(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
