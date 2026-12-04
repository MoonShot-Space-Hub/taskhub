"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  attachSopPdf,
  prepareSopDocImage,
  prepareSopPdf,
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

/** A one-time upload link for a picture inserted anywhere in the document editor. */
export async function prepareSopDocImageAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareSopDocImage(await getCurrentEmployee(), id, file);
}
