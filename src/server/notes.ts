import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CHAT_BUCKET, baseMime, isAllowedMime, safeFileName } from "@/lib/chat-files";
import { MAX_NOTE_FILE_BYTES, MAX_RECORDING_SECONDS, cleanUrl } from "@/lib/notes";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { canPostInChat } from "./chat-files";
import { sendMessage } from "./messages";

/**
 * My Notes: a private notebook for every person (text, photos, PDFs, recordings).
 * Only the owner can read it. Sending to a chat shares that one note or file.
 * Nothing is deleted — notes and attachments are archived.
 */

type Db = ReturnType<typeof createServiceClient>;
export type NoteResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: "notFound" | "notAllowed" | "fileTooBig" | "fileType" | "generic" };

const uuid = z.uuid();

async function myNote(db: Db, actor: CurrentEmployee, noteId: string) {
  if (!uuid.safeParse(noteId).success) return null;
  const { data } = await db
    .from("notes")
    .select("id, title, body")
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .maybeSingle<{ id: string; title: string; body: string }>();
  return data;
}

/** A folder I own (not archived). Used to validate where a note or folder is going. */
async function myFolder(db: Db, actor: CurrentEmployee, folderId: string) {
  if (!uuid.safeParse(folderId).success) return null;
  const { data } = await db
    .from("notes")
    .select("id")
    .eq("id", folderId)
    .eq("owner_id", actor.id)
    .eq("is_folder", true)
    .is("archived_at", null)
    .maybeSingle<{ id: string }>();
  return data;
}

export async function createNote(
  actor: CurrentEmployee,
  start: { title?: string; body?: string; parentId?: string | null } = {},
): Promise<NoteResult<{ id: string }>> {
  const db = createServiceClient(actor.id);
  if (start.parentId && !(await myFolder(db, actor, start.parentId)))
    return { ok: false, error: "notFound" };
  const { data, error } = await db
    .from("notes")
    .insert({
      owner_id: actor.id,
      title: (start.title ?? "").trim().slice(0, 200),
      body: (start.body ?? "").slice(0, 100_000),
      parent_id: start.parentId ?? null,
    })
    .select("id")
    .single<{ id: string }>();
  return error || !data ? { ok: false, error: "generic" } : { ok: true, id: data.id };
}

/** A folder — just a note row with no body, shown and navigated differently. */
export async function createFolder(
  actor: CurrentEmployee,
  title: string,
  parentId: string | null = null,
): Promise<NoteResult<{ id: string }>> {
  const clean = title.trim().slice(0, 200);
  if (!clean) return { ok: false, error: "generic" };
  const db = createServiceClient(actor.id);
  if (parentId && !(await myFolder(db, actor, parentId))) return { ok: false, error: "notFound" };
  const { data, error } = await db
    .from("notes")
    .insert({ owner_id: actor.id, title: clean, is_folder: true, parent_id: parentId })
    .select("id")
    .single<{ id: string }>();
  return error || !data ? { ok: false, error: "generic" } : { ok: true, id: data.id };
}

export async function renameFolder(
  actor: CurrentEmployee,
  folderId: string,
  title: string,
): Promise<NoteResult> {
  const clean = title.trim().slice(0, 200);
  if (!clean) return { ok: false, error: "generic" };
  const { data } = await createServiceClient(actor.id)
    .from("notes")
    .update({ title: clean })
    .eq("id", folderId)
    .eq("owner_id", actor.id)
    .eq("is_folder", true)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

async function parentOf(db: Db, actor: CurrentEmployee, noteId: string): Promise<string | null> {
  const { data } = await db
    .from("notes")
    .select("parent_id")
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .maybeSingle<{ parent_id: string | null }>();
  return data?.parent_id ?? null;
}

/** Walks up from startId through parent_id, following only this owner's own rows. */
async function ancestorsOf(db: Db, actor: CurrentEmployee, startId: string): Promise<string[]> {
  const chain: string[] = [];
  let current: string | null = startId;
  for (let i = 0; i < 50 && current; i++) {
    current = await parentOf(db, actor, current);
    if (current) chain.push(current);
  }
  return chain;
}

/** Moves a note or folder to another folder (or to the top, with parentId null). */
export async function moveNote(
  actor: CurrentEmployee,
  noteId: string,
  parentId: string | null,
): Promise<NoteResult> {
  if (!uuid.safeParse(noteId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: moving } = await db
    .from("notes")
    .select("id, is_folder")
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .maybeSingle<{ id: string; is_folder: boolean }>();
  if (!moving) return { ok: false, error: "notFound" };

  if (parentId) {
    if (parentId === noteId) return { ok: false, error: "notAllowed" };
    if (!(await myFolder(db, actor, parentId))) return { ok: false, error: "notFound" };
    // Moving a folder into one of its own descendants would orphan it from the root.
    if (moving.is_folder && (await ancestorsOf(db, actor, parentId)).includes(noteId)) {
      return { ok: false, error: "notAllowed" };
    }
  }

  const { data } = await db
    .from("notes")
    .update({ parent_id: parentId })
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

const noteInput = z.object({
  title: z.string().max(200),
  body: z.string().max(100_000),
});

/** Autosave of the title and text. */
export async function saveNote(
  actor: CurrentEmployee,
  noteId: string,
  raw: unknown,
): Promise<NoteResult> {
  const parsed = noteInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  if (!uuid.safeParse(noteId).success) return { ok: false, error: "notFound" };
  const { data } = await createServiceClient(actor.id)
    .from("notes")
    .update({ title: parsed.data.title.trim(), body: parsed.data.body })
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

export async function setNoteFlags(
  actor: CurrentEmployee,
  noteId: string,
  flags: { pinned?: boolean; archived?: boolean },
): Promise<NoteResult> {
  if (!uuid.safeParse(noteId).success) return { ok: false, error: "notFound" };
  const change: Record<string, unknown> = {};
  if (flags.pinned !== undefined) change.pinned = flags.pinned;
  if (flags.archived !== undefined)
    change.archived_at = flags.archived ? new Date().toISOString() : null;
  const { data } = await createServiceClient(actor.id)
    .from("notes")
    .update(change)
    .eq("id", noteId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

const uploadInput = z.object({
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().min(1),
});

/** A one-time upload link for a photo / PDF / recording in my note. */
export async function prepareNoteUpload(
  actor: CurrentEmployee,
  noteId: string,
  raw: unknown,
): Promise<NoteResult<{ path: string; token: string }>> {
  const parsed = uploadInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "generic" };
  if (parsed.data.size > MAX_NOTE_FILE_BYTES) return { ok: false, error: "fileTooBig" };
  if (!isAllowedMime(parsed.data.mime)) return { ok: false, error: "fileType" };
  const db = createServiceClient(actor.id);
  if (!(await myNote(db, actor, noteId))) return { ok: false, error: "notFound" };

  const path = `notes/${actor.id}/${noteId}/${randomUUID()}-${safeFileName(parsed.data.name)}`;
  const { data, error } = await db.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Could not prepare note upload:", error?.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, path: data.path, token: data.token };
}

const attachInput = z.object({
  path: z.string().max(400),
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().min(1).max(MAX_NOTE_FILE_BYTES),
  durationSeconds: z.number().int().min(0).max(MAX_RECORDING_SECONDS).nullable().optional(),
});

/** Records an uploaded file on my note (the file must really be in storage). */
export async function attachNoteFile(
  actor: CurrentEmployee,
  noteId: string,
  raw: unknown,
): Promise<NoteResult<{ id: string }>> {
  const parsed = attachInput.safeParse(raw);
  if (!parsed.success || !isAllowedMime(parsed.data.mime)) return { ok: false, error: "fileType" };
  const file = parsed.data;
  const prefix = `notes/${actor.id}/${noteId}/`;
  if (!file.path.startsWith(prefix) || file.path.includes(".."))
    return { ok: false, error: "notAllowed" };
  const db = createServiceClient(actor.id);
  if (!(await myNote(db, actor, noteId))) return { ok: false, error: "notFound" };

  const objectName = file.path.slice(prefix.length);
  const { data: found } = await db.storage
    .from(CHAT_BUCKET)
    .list(prefix.slice(0, -1), { search: objectName, limit: 1 });
  if (!found?.some((o) => o.name === objectName)) return { ok: false, error: "generic" };

  const { data, error } = await db
    .from("note_files")
    .insert({
      note_id: noteId,
      owner_id: actor.id,
      storage_path: file.path,
      name: file.name,
      mime: baseMime(file.mime),
      size: file.size,
      duration_seconds: file.durationSeconds ?? null,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return { ok: false, error: "generic" };
  // Adding a file counts as a change to the note (it moves to the top).
  await db.from("notes").update({ updated_at: new Date().toISOString() }).eq("id", noteId);
  return { ok: true, id: data.id };
}

export async function archiveNoteFile(actor: CurrentEmployee, fileId: string): Promise<NoteResult> {
  if (!uuid.safeParse(fileId).success) return { ok: false, error: "notFound" };
  const { data } = await createServiceClient(actor.id)
    .from("note_files")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", fileId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

function validTargets(targetIds: string[]) {
  return [...new Set(targetIds.filter((id) => uuid.safeParse(id).success))].slice(0, 10);
}

/** Send the text of my note to up to 10 chats. */
export async function shareNote(
  actor: CurrentEmployee,
  noteId: string,
  targetIds: string[],
): Promise<NoteResult> {
  const db = createServiceClient(actor.id);
  const note = await myNote(db, actor, noteId);
  if (!note) return { ok: false, error: "notFound" };
  const text = [note.title && `📝 ${note.title}`, note.body]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 10_000);
  if (!text.trim()) return { ok: false, error: "generic" };
  const targets = validTargets(targetIds);
  if (targets.length === 0) return { ok: false, error: "generic" };
  for (const target of targets) {
    const result = await sendMessage(actor, target, text);
    if (!result.ok)
      return { ok: false, error: result.error === "notAllowed" ? "notAllowed" : "generic" };
  }
  return { ok: true };
}

/** Send one file / recording from my notes to up to 10 chats. Everyone there can open and download it. */
export async function shareNoteFile(
  actor: CurrentEmployee,
  fileId: string,
  targetIds: string[],
): Promise<NoteResult> {
  if (!uuid.safeParse(fileId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: file } = await db
    .from("note_files")
    .select("storage_path, name, mime, size")
    .eq("id", fileId)
    .eq("owner_id", actor.id)
    .is("archived_at", null)
    .maybeSingle<{ storage_path: string; name: string; mime: string; size: number }>();
  if (!file) return { ok: false, error: "notFound" };
  const targets = validTargets(targetIds);
  if (targets.length === 0) return { ok: false, error: "generic" };

  for (const target of targets) {
    if (!(await canPostInChat(actor, target))) return { ok: false, error: "notAllowed" };
    const { data: row } = await db
      .from("files")
      .insert({
        provider: "supabase",
        storage_path: file.storage_path,
        name: file.name,
        mime: file.mime,
        size: file.size,
        uploaded_by: actor.id,
        visibility: "conversation",
        conversation_id: target,
      })
      .select("id")
      .single<{ id: string }>();
    if (!row) return { ok: false, error: "generic" };
    const result = await sendMessage(actor, target, "", { fileId: row.id });
    if (!result.ok) return { ok: false, error: "generic" };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Reads (session, Row Level Security: only my own notes)
// ---------------------------------------------------------------------------

export type NoteSummary = {
  id: string;
  title: string;
  snippet: string;
  pinned: boolean;
  archived: boolean;
  updatedAt: string;
  files: number;
  isFolder: boolean;
  parentId: string | null;
};

export type NoteFile = {
  id: string;
  name: string;
  mime: string;
  size: number;
  durationSeconds: number | null;
  createdAt: string;
};

export type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  files: NoteFile[];
  parentId: string | null;
};

type NoteRow = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  parent_id: string | null;
  is_folder: boolean;
};
type FileRow = {
  id: string;
  note_id: string;
  name: string;
  mime: string;
  size: number;
  duration_seconds: number | null;
  created_at: string;
};

function toFile(f: FileRow): NoteFile {
  return {
    id: f.id,
    name: f.name,
    mime: f.mime,
    size: Number(f.size),
    durationSeconds: f.duration_seconds,
    createdAt: f.created_at,
  };
}

const NOTE_SUMMARY_COLUMNS =
  "id, title, body, pinned, archived_at, created_at, updated_at, parent_id, is_folder";

function toSummary(n: NoteRow, fileCount: number): NoteSummary {
  return {
    id: n.id,
    title: n.title,
    snippet: n.body.slice(0, 200),
    pinned: n.pinned,
    archived: Boolean(n.archived_at),
    updatedAt: n.updated_at,
    files: fileCount,
    isFolder: n.is_folder,
    parentId: n.parent_id,
  };
}

/** Home's quick preview: real notes only (never a folder) from anywhere in the tree. */
export async function loadMyNotes(): Promise<NoteSummary[]> {
  const supabase = await createSessionClient();
  const [{ data: notes }, { data: files }] = await Promise.all([
    supabase
      .from("notes")
      .select(NOTE_SUMMARY_COLUMNS)
      .eq("is_folder", false)
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase.from("note_files").select("note_id").is("archived_at", null).limit(5000),
  ]);
  const counts = new Map<string, number>();
  for (const f of files ?? [])
    counts.set(f.note_id as string, (counts.get(f.note_id as string) ?? 0) + 1);
  return ((notes ?? []) as NoteRow[]).map((n) => toSummary(n, counts.get(n.id) ?? 0));
}

/** This folder's direct subfolders (not archived), for navigation rows. */
export async function loadSubfolders(folderId: string | null): Promise<NoteSummary[]> {
  if (folderId && !uuid.safeParse(folderId).success) return [];
  const supabase = await createSessionClient();
  let query = supabase
    .from("notes")
    .select(NOTE_SUMMARY_COLUMNS)
    .eq("is_folder", true)
    .is("archived_at", null)
    .order("title")
    .limit(1000);
  query = folderId ? query.eq("parent_id", folderId) : query.is("parent_id", null);
  const { data } = await query;
  return ((data ?? []) as NoteRow[]).map((n) => toSummary(n, 0));
}

/** This folder's direct notes, in full (text + files) — same shape loadNotes() returns. */
export async function loadFolderNotes(folderId: string | null): Promise<Note[]> {
  if (folderId && !uuid.safeParse(folderId).success) return [];
  const supabase = await createSessionClient();
  let notesQuery = supabase
    .from("notes")
    .select(NOTE_SUMMARY_COLUMNS)
    .eq("is_folder", false)
    .is("archived_at", null)
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false });
  notesQuery = folderId ? notesQuery.eq("parent_id", folderId) : notesQuery.is("parent_id", null);
  const { data: notes } = await notesQuery;
  const ids = (notes ?? []).map((n) => (n as NoteRow).id);
  const { data: files } =
    ids.length > 0
      ? await supabase
          .from("note_files")
          .select("id, note_id, name, mime, size, duration_seconds, created_at")
          .is("archived_at", null)
          .in("note_id", ids)
          .order("created_at")
      : { data: [] };
  return ((notes ?? []) as NoteRow[]).map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    pinned: n.pinned,
    archived: Boolean(n.archived_at),
    createdAt: n.created_at,
    updatedAt: n.updated_at,
    parentId: n.parent_id,
    files: ((files ?? []) as FileRow[]).filter((f) => f.note_id === n.id).map(toFile),
  }));
}

/** The folder a note/folder lives in, and its own folder (for "Move to…" and breadcrumbs). */
export async function loadMyFolders(): Promise<
  { id: string; title: string; parentId: string | null }[]
> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("notes")
    .select("id, title, parent_id")
    .eq("is_folder", true)
    .is("archived_at", null)
    .order("title")
    .limit(1000);
  return (data ?? []).map((f) => ({
    id: f.id as string,
    title: f.title as string,
    parentId: f.parent_id as string | null,
  }));
}

/** Breadcrumb trail from the top down to this folder (empty = already at the top). */
export async function loadFolderPath(
  folderId: string | null,
): Promise<{ id: string; title: string }[]> {
  if (!folderId || !uuid.safeParse(folderId).success) return [];
  const folders = await loadMyFolders();
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: { id: string; title: string }[] = [];
  let current = byId.get(folderId);
  for (let i = 0; current && i < 50; i++) {
    path.unshift({ id: current.id, title: current.title });
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

/** Full notes with their files (one, or all of mine for "Download all"). */
export async function loadNotes(noteId?: string): Promise<Note[]> {
  if (noteId && !uuid.safeParse(noteId).success) return [];
  const supabase = await createSessionClient();
  let notesQuery = supabase
    .from("notes")
    .select(NOTE_SUMMARY_COLUMNS)
    .eq("is_folder", false) // a folder is never opened as a note
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false });
  let filesQuery = supabase
    .from("note_files")
    .select("id, note_id, name, mime, size, duration_seconds, created_at")
    .is("archived_at", null)
    .order("created_at");
  if (noteId) {
    notesQuery = notesQuery.eq("id", noteId);
    filesQuery = filesQuery.eq("note_id", noteId);
  } else {
    notesQuery = notesQuery.is("archived_at", null);
  }
  const [{ data: notes }, { data: files }] = await Promise.all([notesQuery, filesQuery]);
  return ((notes ?? []) as NoteRow[]).map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    pinned: n.pinned,
    archived: Boolean(n.archived_at),
    createdAt: n.created_at,
    updatedAt: n.updated_at,
    parentId: n.parent_id,
    files: ((files ?? []) as FileRow[]).filter((f) => f.note_id === n.id).map(toFile),
  }));
}

// ---------------------------------------------------------------------------
// Link buttons (Google Sheets, Drive, …): a name, the link, an optional description.
// ---------------------------------------------------------------------------

export type NoteLink = { id: string; url: string; label: string; description: string };

const linkInput = z.object({
  url: z.string().max(2000),
  label: z.string().max(80),
  description: z.string().max(300).optional(),
});

function linkRow(raw: unknown) {
  const parsed = linkInput.safeParse(raw);
  if (!parsed.success) return null;
  const url = cleanUrl(parsed.data.url);
  if (!url) return null;
  const label = parsed.data.label.trim() || new URL(url).hostname.replace(/^www\./, "");
  return { url, label: label.slice(0, 80), description: (parsed.data.description ?? "").trim() };
}

export async function addLink(actor: CurrentEmployee, raw: unknown): Promise<NoteResult> {
  const row = linkRow(raw);
  if (!row) return { ok: false, error: "fileType" };
  const { error } = await createServiceClient(actor.id)
    .from("note_links")
    .insert({ ...row, owner_id: actor.id });
  return error ? { ok: false, error: "generic" } : { ok: true };
}

export async function updateLink(
  actor: CurrentEmployee,
  linkId: string,
  raw: unknown,
): Promise<NoteResult> {
  if (!uuid.safeParse(linkId).success) return { ok: false, error: "notFound" };
  const row = linkRow(raw);
  if (!row) return { ok: false, error: "fileType" };
  const { data } = await createServiceClient(actor.id)
    .from("note_links")
    .update(row)
    .eq("id", linkId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Removing a link archives it (nothing is deleted). */
export async function archiveLink(actor: CurrentEmployee, linkId: string): Promise<NoteResult> {
  if (!uuid.safeParse(linkId).success) return { ok: false, error: "notFound" };
  const { data } = await createServiceClient(actor.id)
    .from("note_links")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", linkId)
    .eq("owner_id", actor.id)
    .select("id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

export async function loadMyLinks(): Promise<NoteLink[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("note_links")
    .select("id, url, label, description")
    .is("archived_at", null)
    .order("created_at")
    .limit(200);
  return (data ?? []) as NoteLink[];
}
