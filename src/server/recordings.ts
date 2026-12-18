import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { baseMime, recordingExt } from "@/lib/chat-files";
import {
  canRenameRecording,
  clock,
  joinTranscript,
  MAX_MEETING_SECONDS,
  MAX_PART_BYTES,
  MAX_PARTS,
  MAX_TRANSCRIBE_ATTEMPTS,
  PART_SECONDS,
  type PartStatus,
  vocabularyPrompt,
} from "@/lib/recordings";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
export { canRenameRecording } from "@/lib/recordings";
import { canPostInChat } from "./chat-files";
import { sendMessage } from "./messages";
import { fileBucket, fileExists, fileLink, prepareUpload, type PreparedUpload } from "./storage";
import { canTranscribe, transcribeAudio } from "./transcribe";

/**
 * Meeting recordings (owner, 2026-12-17) — see migration 9700 for who can read them.
 * The phone records in ~5-minute pieces; each piece is uploaded and transcribed as
 * soon as it is done. The 5-minute timer (jobs.ts) picks up any piece the phone
 * could not get transcribed (no signal, app closed, AI busy) and retries it.
 */

type Db = ReturnType<typeof createServiceClient>;
export type RecordingResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: "notFound" | "notAllowed" | "fileTooBig" | "fileType" | "generic" };

const uuid = z.string().uuid();
const AUDIO = ["audio/mp4", "audio/webm", "audio/ogg", "audio/x-m4a", "audio/aac", "audio/mpeg"];

async function myRecording(db: Db, actor: CurrentEmployee, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await db
    .from("meeting_recordings")
    .select("id, owner_id, archived_at")
    .eq("id", id)
    .eq("owner_id", actor.id)
    .is("archived_at", null)
    .maybeSingle<{ id: string }>();
  return data;
}

/** Starts a recording, shared with the recorder's department(s). */
export async function startRecording(
  actor: CurrentEmployee,
  title: string,
): Promise<RecordingResult<{ id: string }>> {
  const db = createServiceClient(actor.id);
  const { data, error } = await db
    .from("meeting_recordings")
    .insert({
      owner_id: actor.id,
      team_ids: [...new Set([...actor.teamIds, ...actor.leadTeamIds])],
      title: title.trim().slice(0, 200),
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return { ok: false, error: "generic" };
  return { ok: true, id: data.id };
}

const partInput = z.object({
  partNo: z
    .number()
    .int()
    .min(0)
    .max(MAX_PARTS - 1),
  mime: z.string().max(100),
  size: z.number().int().min(1).max(MAX_PART_BYTES),
});

/** A one-time upload link for one piece. */
export async function prepareRecordingPart(
  actor: CurrentEmployee,
  recordingId: string,
  raw: unknown,
): Promise<RecordingResult<PreparedUpload>> {
  const parsed = partInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  const mime = baseMime(parsed.data.mime);
  if (!AUDIO.includes(mime)) return { ok: false, error: "fileType" };
  const db = createServiceClient(actor.id);
  if (!(await myRecording(db, actor, recordingId))) return { ok: false, error: "notFound" };
  const no = String(parsed.data.partNo).padStart(3, "0");
  const path = `recordings/${actor.id}/${recordingId}/${no}-${randomUUID()}.${recordingExt(mime)}`;
  const prepared = await prepareUpload(db, path, { maxBytes: MAX_PART_BYTES, mime });
  if (!prepared) return { ok: false, error: "generic" };
  return { ok: true, ...prepared };
}

const attachInput = partInput.extend({
  path: z.string().max(400),
  durationSeconds: z
    .number()
    .int()
    .min(0)
    .max(PART_SECONDS * 2),
});

/** Records an uploaded piece (it must really be in storage). Safe to send twice. */
export async function attachRecordingPart(
  actor: CurrentEmployee,
  recordingId: string,
  raw: unknown,
): Promise<RecordingResult<{ partId: string }>> {
  const parsed = attachInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  const part = parsed.data;
  const prefix = `recordings/${actor.id}/${recordingId}/`;
  if (!part.path.startsWith(prefix) || part.path.includes(".."))
    return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  if (!(await myRecording(db, actor, recordingId))) return { ok: false, error: "notFound" };

  const { data: existing } = await db
    .from("meeting_recording_parts")
    .select("id, storage_path")
    .eq("recording_id", recordingId)
    .eq("part_no", part.partNo)
    .maybeSingle<{ id: string; storage_path: string }>();
  if (existing) return { ok: true, partId: existing.id };

  if (part.path.slice(prefix.length).includes("/") || !(await fileExists(db, part.path)))
    return { ok: false, error: "generic" };
  const { data, error } = await db
    .from("meeting_recording_parts")
    .insert({
      recording_id: recordingId,
      part_no: part.partNo,
      storage_path: part.path,
      mime: baseMime(part.mime),
      size: part.size,
      duration_seconds: part.durationSeconds,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return { ok: false, error: "generic" };
  await updateDuration(db, recordingId);
  return { ok: true, partId: data.id };
}

async function updateDuration(db: Db, recordingId: string) {
  const { data } = await db
    .from("meeting_recording_parts")
    .select("duration_seconds")
    .eq("recording_id", recordingId);
  const total = (data ?? []).reduce(
    (sum, p: { duration_seconds: number }) => sum + p.duration_seconds,
    0,
  );
  await db
    .from("meeting_recordings")
    .update({ duration_seconds: Math.min(MAX_MEETING_SECONDS, total) })
    .eq("id", recordingId);
}

/** Marks the recording as finished (title can be set or changed here too). */
export async function finishRecording(
  actor: CurrentEmployee,
  recordingId: string,
  title: string | null,
): Promise<RecordingResult> {
  const db = createServiceClient(actor.id);
  if (!(await myRecording(db, actor, recordingId))) return { ok: false, error: "notFound" };
  await db
    .from("meeting_recordings")
    .update({
      ended_at: new Date().toISOString(),
      ...(title !== null ? { title: title.trim().slice(0, 200) } : {}),
    })
    .eq("id", recordingId);
  return { ok: true };
}

export async function renameRecording(
  actor: CurrentEmployee,
  recordingId: string,
  title: string,
): Promise<RecordingResult> {
  if (!uuid.safeParse(recordingId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: rec } = await db
    .from("meeting_recordings")
    .select("owner_id, team_ids")
    .eq("id", recordingId)
    .is("archived_at", null)
    .maybeSingle<{ owner_id: string; team_ids: string[] }>();
  if (!rec) return { ok: false, error: "notFound" };
  if (!canRenameRecording(actor, rec.owner_id, rec.team_ids))
    return { ok: false, error: "notAllowed" };
  await db
    .from("meeting_recordings")
    .update({ title: title.trim().slice(0, 200) })
    .eq("id", recordingId);
  return { ok: true };
}

/** "Remove": hidden from the lists, kept in the database and storage (golden rule 3). */
export async function archiveRecording(
  actor: CurrentEmployee,
  recordingId: string,
): Promise<RecordingResult> {
  if (!uuid.safeParse(recordingId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  let q = db
    .from("meeting_recordings")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", recordingId)
    .is("archived_at", null);
  if (actor.accessLevel !== "SUPER_ADMIN") q = q.eq("owner_id", actor.id);
  const { data } = await q.select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

// ---------------------------------------------------------------------------
// Transcribing
// ---------------------------------------------------------------------------

/** Names the model should expect: leaders first, then the recording's departments. */
async function namesFor(db: Db, teamIds: readonly string[]): Promise<string[]> {
  const { data: leaders } = await db
    .from("employees")
    .select("name")
    .eq("active", true)
    .eq("is_hidden", false)
    .in("access_level", ["SUPER_ADMIN", "FOUNDER", "MANAGER"]);
  const { data: members } = teamIds.length
    ? await db
        .from("employee_teams")
        .select("employees!inner(name, active)")
        .in("team_id", teamIds as string[])
        .is("removed_at", null)
    : { data: [] };
  const names = [
    ...(leaders ?? []).map((e: { name: string }) => e.name),
    ...((members ?? []) as unknown as { employees: { name: string; active: boolean } }[])
      .filter((m) => m.employees?.active)
      .map((m) => m.employees.name),
  ];
  return [...new Set(names)].slice(0, 40);
}

/**
 * Transcribes one piece, if nobody else is already doing it. Claims the row first
 * (status → working), so two callers never transcribe the same piece twice.
 */
export async function transcribePart(db: Db, partId: string): Promise<"done" | "failed" | "skip"> {
  if (!canTranscribe()) return "skip";
  const staleClaim = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: claimed } = await db
    .from("meeting_recording_parts")
    .update({ status: "working", claimed_at: new Date().toISOString() })
    .eq("id", partId)
    .lt("attempts", MAX_TRANSCRIBE_ATTEMPTS)
    .or(`status.in.(waiting,failed),and(status.eq.working,claimed_at.lt.${staleClaim})`)
    .select("id, recording_id, storage_path, mime, duration_seconds, attempts")
    .maybeSingle<{
      id: string;
      recording_id: string;
      storage_path: string;
      mime: string;
      duration_seconds: number;
      attempts: number;
    }>();
  if (!claimed) return "skip";
  const attempts = claimed.attempts + 1;
  try {
    const bucket = fileBucket();
    const object = bucket ? await bucket.get(claimed.storage_path) : null;
    if (!object) throw new Error("Audio file not found in storage");
    const audio = new Uint8Array(await new Response(object.body).arrayBuffer());
    const { data: rec } = await db
      .from("meeting_recordings")
      .select("team_ids")
      .eq("id", claimed.recording_id)
      .single<{ team_ids: string[] }>();
    const names = await namesFor(db, rec?.team_ids ?? []);
    const result = await transcribeAudio(audio, claimed.mime, claimed.duration_seconds, {
      prompt: vocabularyPrompt(names),
      names,
    });
    await db
      .from("meeting_recording_parts")
      .update({
        status: "done",
        transcript: result.text.slice(0, 200000),
        language: result.language,
        engine: result.engine,
        attempts,
        last_error: null,
        transcribed_at: new Date().toISOString(),
      })
      .eq("id", claimed.id);
    return "done";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Transcribing a recording piece failed:", message);
    await db
      .from("meeting_recording_parts")
      .update({ status: "failed", attempts, last_error: message.slice(0, 500) })
      .eq("id", claimed.id);
    return "failed";
  }
}

/** The phone asks right after uploading a piece: transcribe it now. */
export async function transcribeMyPart(
  actor: CurrentEmployee,
  partId: string,
): Promise<RecordingResult<{ status: "done" | "failed" | "skip" }>> {
  if (!uuid.safeParse(partId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("meeting_recording_parts")
    .select("id, meeting_recordings!inner(owner_id)")
    .eq("id", partId)
    .eq("meeting_recordings.owner_id", actor.id)
    .maybeSingle();
  if (!data) return { ok: false, error: "notFound" };
  return { ok: true, status: await transcribePart(db, partId) };
}

/** "Try again" on a recording whose transcript failed: its recorder or the Super Admin. */
export async function retryTranscript(
  actor: CurrentEmployee,
  recordingId: string,
): Promise<RecordingResult> {
  if (!uuid.safeParse(recordingId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  let q = db.from("meeting_recordings").select("id").eq("id", recordingId);
  if (actor.accessLevel !== "SUPER_ADMIN") q = q.eq("owner_id", actor.id);
  if (!(await q.maybeSingle()).data) return { ok: false, error: "notFound" };
  await db
    .from("meeting_recording_parts")
    .update({ status: "waiting", attempts: 0 })
    .eq("recording_id", recordingId)
    .eq("status", "failed");
  return { ok: true };
}

/**
 * 5-minute timer: transcribe pieces still waiting (or failed and not yet out of
 * tries), oldest first, for up to `budgetMs`. A piece gets a minute's grace so the
 * phone's own request goes first.
 */
export async function transcribeWaiting(db: Db, budgetMs = 40_000): Promise<number> {
  if (!canTranscribe()) return 0;
  const started = Date.now();
  const graceCutoff = new Date(Date.now() - 60 * 1000).toISOString();
  const { data } = await db
    .from("meeting_recording_parts")
    .select("id")
    .in("status", ["waiting", "failed", "working"])
    .lt("attempts", MAX_TRANSCRIBE_ATTEMPTS)
    .lt("created_at", graceCutoff)
    .order("created_at")
    .limit(12);
  let done = 0;
  for (const { id } of (data ?? []) as { id: string }[]) {
    if (Date.now() - started > budgetMs) break;
    if ((await transcribePart(db, id)) === "done") done += 1;
  }
  return done;
}

// ---------------------------------------------------------------------------
// Reading (RLS: only recordings the signed-in person may read)
// ---------------------------------------------------------------------------

export type RecordingSummary = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  teamIds: string[];
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  /** Pieces in order (status only; the text is on the meeting's own page). */
  parts: { id: string; partNo: number; status: PartStatus; durationSeconds: number }[];
};

type RecordingRow = {
  id: string;
  title: string;
  owner_id: string;
  team_ids: string[];
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  owner: { name: string } | null;
  meeting_recording_parts: {
    id: string;
    part_no: number;
    status: PartStatus;
    duration_seconds: number;
  }[];
};

const SUMMARY =
  "id, title, owner_id, team_ids, started_at, ended_at, duration_seconds, owner:employees!meeting_recordings_owner_id_fkey(name), meeting_recording_parts(id, part_no, status, duration_seconds)";

function toSummary(r: RecordingRow): RecordingSummary {
  return {
    id: r.id,
    title: r.title,
    ownerId: r.owner_id,
    ownerName: r.owner?.name ?? "—",
    teamIds: r.team_ids,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: r.duration_seconds,
    parts: (r.meeting_recording_parts ?? [])
      .map((p) => ({
        id: p.id,
        partNo: p.part_no,
        status: p.status,
        durationSeconds: p.duration_seconds,
      }))
      .sort((a, b) => a.partNo - b.partNo),
  };
}

export async function loadRecordings(): Promise<RecordingSummary[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meeting_recordings")
    .select(SUMMARY)
    .is("archived_at", null)
    .order("started_at", { ascending: false })
    .limit(100);
  // A recording with no audio after 15 minutes was started by mistake (or the phone
  // never sent anything): keep it out of the folders.
  const cutoff = Date.now() - 15 * 60 * 1000;
  return ((data ?? []) as unknown as RecordingRow[])
    .map(toSummary)
    .filter((r) => r.parts.length > 0 || new Date(r.startedAt).getTime() > cutoff);
}

export type RecordingDetail = RecordingSummary & {
  pieces: {
    id: string;
    partNo: number;
    status: PartStatus;
    transcript: string | null;
    durationSeconds: number;
    engine: string | null;
    mime: string;
    url: string | null;
  }[];
};

export async function loadRecording(id: string): Promise<RecordingDetail | null> {
  if (!uuid.safeParse(id).success) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meeting_recordings")
    .select(SUMMARY)
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle();
  if (!data) return null; // not allowed (RLS) or not there
  const summary = toSummary(data as unknown as RecordingRow);
  const { data: rows } = await supabase
    .from("meeting_recording_parts")
    .select("id, part_no, status, transcript, duration_seconds, engine, storage_path, mime")
    .eq("recording_id", id)
    .order("part_no");
  // Allowed to read the recording (checked above via RLS), so links may be made.
  const db = createServiceClient(null);
  const pieces = await Promise.all(
    (
      (rows ?? []) as {
        id: string;
        part_no: number;
        status: PartStatus;
        transcript: string | null;
        duration_seconds: number;
        engine: string | null;
        storage_path: string;
        mime: string;
      }[]
    ).map(async (p) => ({
      id: p.id,
      partNo: p.part_no,
      status: p.status,
      transcript: p.transcript,
      durationSeconds: p.duration_seconds,
      engine: p.engine,
      mime: p.mime,
      url: await fileLink(db, p.storage_path),
    })),
  );
  return { ...summary, pieces };
}

// ---------------------------------------------------------------------------
// Sharing into chats (owner, 2026-12-18: "share the recording in the messages")
// ---------------------------------------------------------------------------

/**
 * Sends a recording to up to 10 chats: one message with the title and transcript,
 * then the audio pieces as files (everyone in the chat can play and download them).
 * Anyone who may read the recording may share it.
 */
export async function shareRecording(
  actor: CurrentEmployee,
  recordingId: string,
  targetIds: string[],
): Promise<RecordingResult> {
  const recording = await loadRecording(recordingId); // RLS: only if I may read it
  if (!recording) return { ok: false, error: "notFound" };
  const targets = [...new Set(targetIds.filter((id) => uuid.safeParse(id).success))].slice(0, 10);
  if (targets.length === 0) return { ok: false, error: "generic" };

  const db = createServiceClient(actor.id);
  const { data: rows } = await db
    .from("meeting_recording_parts")
    .select("part_no, storage_path, mime, size")
    .eq("recording_id", recordingId)
    .order("part_no");
  const parts = (rows ?? []) as {
    part_no: number;
    storage_path: string;
    mime: string;
    size: number;
  }[];
  const transcript = joinTranscript(recording.pieces);
  const heading = `🎙️ ${recording.title || "Meeting"} · ${recording.ownerName} · ${clock(recording.durationSeconds)}`;
  const limit = 9_000;
  const text =
    transcript.length > limit
      ? `${heading}\n\n${transcript.slice(0, limit)}…\n\n(Full transcript in MV Connect › Recordings)`
      : `${heading}\n\n${transcript || "(Transcript not ready yet)"}`;

  for (const target of targets) {
    if (!(await canPostInChat(actor, target))) return { ok: false, error: "notAllowed" };
    const sent = await sendMessage(actor, target, text);
    if (!sent.ok)
      return { ok: false, error: sent.error === "notAllowed" ? "notAllowed" : "generic" };
    for (const part of parts) {
      const { data: row } = await db
        .from("files")
        .insert({
          provider: "supabase",
          storage_path: part.storage_path,
          name: `${(recording.title || "meeting").slice(0, 60)}-part-${part.part_no + 1}.${part.storage_path.split(".").pop()}`,
          mime: part.mime,
          size: part.size,
          uploaded_by: actor.id,
          visibility: "conversation",
          conversation_id: target,
        })
        .select("id")
        .single<{ id: string }>();
      if (!row) return { ok: false, error: "generic" };
      const result = await sendMessage(actor, target, "", { fileId: row.id, silent: true });
      if (!result.ok) return { ok: false, error: "generic" };
    }
  }
  return { ok: true };
}

/** Transcript progress for the open recording page (light: no audio links). */
export async function loadRecordingStatus(id: string): Promise<PartStatus[] | null> {
  if (!uuid.safeParse(id).success) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meeting_recording_parts")
    .select("status")
    .eq("recording_id", id);
  return data ? (data as { status: PartStatus }[]).map((p) => p.status) : null;
}
