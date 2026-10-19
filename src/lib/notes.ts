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

/** "docs.google.com/…" → "https://docs.google.com/…"; only http(s) links are kept. */
export function cleanUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  // "javascript:…" keeps its scheme (and is refused); "site.com:8080/x" is a host + port.
  const withScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString().slice(0, 2000);
  } catch {
    return null;
  }
}
