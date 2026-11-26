"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  addLink,
  archiveLink,
  archiveNoteFile,
  attachNoteFile,
  createFolder,
  createNote,
  moveNote,
  prepareNoteUpload,
  renameFolder,
  saveNote,
  setNoteFlags,
  shareNote,
  shareNoteFile,
  updateLink,
} from "@/server/notes";

export async function createNoteAction(
  start: { title?: string; body?: string; parentId?: string | null } = {},
) {
  const result = await createNote(await getCurrentEmployee(), {
    title: typeof start.title === "string" ? start.title : "",
    body: typeof start.body === "string" ? start.body : "",
    parentId: start.parentId ?? null,
  });
  if (result.ok) revalidatePath("/notes");
  return result;
}

export async function createFolderAction(title: string, parentId: string | null = null) {
  const result = await createFolder(await getCurrentEmployee(), title, parentId);
  if (result.ok) revalidatePath("/notes");
  return result;
}

export async function renameFolderAction(folderId: string, title: string) {
  const result = await renameFolder(await getCurrentEmployee(), folderId, title);
  if (result.ok) revalidatePath("/notes");
  return result;
}

export async function moveNoteAction(noteId: string, parentId: string | null) {
  const result = await moveNote(await getCurrentEmployee(), noteId, parentId);
  if (result.ok) revalidatePath("/notes", "layout");
  return result;
}

export async function saveNoteAction(noteId: string, note: { title: string; body: string }) {
  return saveNote(await getCurrentEmployee(), noteId, note);
}

export async function setNoteFlagsAction(
  noteId: string,
  flags: { pinned?: boolean; archived?: boolean },
) {
  const result = await setNoteFlags(await getCurrentEmployee(), noteId, flags);
  if (result.ok) revalidatePath("/notes", "layout");
  return result;
}

export async function prepareNoteUploadAction(
  noteId: string,
  file: { name: string; mime: string; size: number },
) {
  return prepareNoteUpload(await getCurrentEmployee(), noteId, file);
}

export async function attachNoteFileAction(
  noteId: string,
  file: { path: string; name: string; mime: string; size: number; durationSeconds?: number | null },
) {
  const result = await attachNoteFile(await getCurrentEmployee(), noteId, file);
  if (result.ok) revalidatePath("/notes", "layout");
  return result;
}

export async function archiveNoteFileAction(fileId: string) {
  const result = await archiveNoteFile(await getCurrentEmployee(), fileId);
  if (result.ok) revalidatePath("/notes", "layout");
  return result;
}

export async function shareNoteAction(noteId: string, chatIds: string[]) {
  const result = await shareNote(await getCurrentEmployee(), noteId, chatIds);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function shareNoteFileAction(fileId: string, chatIds: string[]) {
  const result = await shareNoteFile(await getCurrentEmployee(), fileId, chatIds);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function addLinkAction(link: { url: string; label: string; description?: string }) {
  const result = await addLink(await getCurrentEmployee(), link);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function updateLinkAction(
  linkId: string,
  link: { url: string; label: string; description?: string },
) {
  const result = await updateLink(await getCurrentEmployee(), linkId, link);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function archiveLinkAction(linkId: string) {
  const result = await archiveLink(await getCurrentEmployee(), linkId);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
