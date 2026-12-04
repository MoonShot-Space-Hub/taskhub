"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  addSopLink,
  attachSopFile,
  attachSopPdf,
  clearSopPdf,
  prepareSopAttachment,
  prepareSopDocImage,
  prepareSopPdf,
  removeSopAttachment,
  reorderSopAttachments,
  saveSop,
  setSopArchived,
  type sopInput,
} from "@/server/sops";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/sops");
  return result;
}

export async function saveSopAction(input: z.input<typeof sopInput>) {
  return refresh(await saveSop(await getCurrentEmployee(), input));
}

export async function setSopArchivedAction(id: string, archived: boolean) {
  return refresh(await setSopArchived(await getCurrentEmployee(), id, archived));
}

export async function prepareSopPdfAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareSopPdf(await getCurrentEmployee(), id, file);
}

export async function attachSopPdfAction(id: string, file: { path: string; name: string }) {
  return refresh(await attachSopPdf(await getCurrentEmployee(), id, file));
}

export async function clearSopPdfAction(id: string) {
  return refresh(await clearSopPdf(await getCurrentEmployee(), id));
}

export async function prepareSopAttachmentAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareSopAttachment(await getCurrentEmployee(), id, file);
}

export async function attachSopFileAction(
  id: string,
  file: { path: string; name: string; mime: string; size: number },
) {
  return refresh(await attachSopFile(await getCurrentEmployee(), id, file));
}

export async function addSopLinkAction(id: string, link: { label: string; url: string }) {
  return refresh(await addSopLink(await getCurrentEmployee(), id, link));
}

export async function removeSopAttachmentAction(id: string, attachmentId: string) {
  return refresh(await removeSopAttachment(await getCurrentEmployee(), id, attachmentId));
}

export async function reorderSopAttachmentsAction(id: string, orderedIds: string[]) {
  return refresh(await reorderSopAttachments(await getCurrentEmployee(), id, orderedIds));
}

/** A one-time upload link for a picture inserted anywhere in the document editor. */
export async function prepareSopDocImageAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareSopDocImage(await getCurrentEmployee(), id, file);
}
