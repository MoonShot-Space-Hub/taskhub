/**
 * Meeting recordings (owner, 2026-12-17): recorded on the phone in pieces, saved
 * as they go, transcribed by Workers AI (Whisper first, Deepgram Nova-3 as fallback).
 */

/** One piece of a recording: saved and transcribed on its own. */
export const PART_SECONDS = 5 * 60;
/** Longest meeting recording (owner: "3 hours"). */
export const MAX_MEETING_SECONDS = 3 * 60 * 60;
/** Most pieces one recording can have (3 hours / 5 minutes, plus room for short ones). */
export const MAX_PARTS = 200;
/** A 5-minute piece at 48 kbit/s is about 1.8 MB; this leaves plenty of room. */
export const MAX_PART_BYTES = 20 * 1024 * 1024;
/** Tries before a piece is left as "failed" (it can still be retried by hand). */
export const MAX_TRANSCRIBE_ATTEMPTS = 5;

export type PartStatus = "waiting" | "working" | "done" | "failed";

export type RecordingPart = {
  partNo: number;
  status: PartStatus;
  transcript: string | null;
  durationSeconds: number;
};

/** Overall state of a recording's transcript, from its pieces. */
export function transcriptState(
  parts: readonly Pick<RecordingPart, "status">[],
): "empty" | "working" | "done" | "partial" {
  if (parts.length === 0) return "empty";
  if (parts.every((p) => p.status === "done")) return "done";
  if (parts.some((p) => p.status === "waiting" || p.status === "working")) return "working";
  return "partial";
}

/** The full transcript: the pieces in order, each with its start time (h:mm:ss). */
export function joinTranscript(parts: readonly RecordingPart[]): string {
  let offset = 0;
  const out: string[] = [];
  for (const part of [...parts].sort((a, b) => a.partNo - b.partNo)) {
    const text = part.transcript?.trim();
    if (text) out.push(`[${clock(offset)}] ${text}`);
    offset += part.durationSeconds;
  }
  return out.join("\n\n");
}

/** 0 → "0:00", 3725 → "1:02:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * Words the speech model should expect (names, company terms): Whisper's
 * initial_prompt. Short on purpose — a long prompt can be repeated back as text.
 */
export function vocabularyPrompt(names: readonly string[]): string {
  const terms = ["MV Connect", "Malkansview", "MoonShot", ...names];
  const unique = [...new Set(terms.map((t) => t.trim()).filter(Boolean))];
  let prompt = "Meeting in English, Hindi and Hinglish. Names: ";
  for (const term of unique) {
    if (prompt.length + term.length > 400) break;
    prompt += `${term}, `;
  }
  return `${prompt.replace(/, $/, "")}.`;
}

/**
 * Whisper sometimes returns junk on silence or noise ("Thank you." over and over,
 * or the prompt itself). True when the text looks like that, so the fallback runs.
 */
export function looksLikeJunk(text: string, seconds: number): boolean {
  const clean = text.trim();
  if (!clean) return seconds >= 20;
  if (clean.startsWith("Meeting in English, Hindi and Hinglish")) return true;
  const words = clean.toLowerCase().split(/\s+/);
  if (words.length >= 12 && new Set(words).size / words.length < 0.15) return true;
  return false;
}

/**
 * Who may rename a meeting: its recorder, the HOD of its department, and the Super
 * Admin (owner, 2026-12-18: "all HODs… rename the meeting name, and super admin").
 */
export function canRenameRecording(
  actor: { id: string; accessLevel: string; leadTeamIds: readonly string[] },
  ownerId: string,
  teamIds: readonly string[],
): boolean {
  return (
    actor.id === ownerId ||
    actor.accessLevel === "SUPER_ADMIN" ||
    actor.leadTeamIds.some((id) => teamIds.includes(id))
  );
}
