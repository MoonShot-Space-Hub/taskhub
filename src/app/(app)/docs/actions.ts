"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { addDocComment, loadDocVersion, saveDoc, setDocFlags, type docInput } from "@/server/docs";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/docs", "layout");
  return result;
}

export async function saveDocAction(input: z.input<typeof docInput>) {
  return refresh(await saveDoc(await getCurrentEmployee(), input));
}

export async function setDocFlagsAction(
  id: string,
  flags: { archived?: boolean; pinned?: boolean },
) {
  return refresh(await setDocFlags(await getCurrentEmployee(), id, flags));
}

export async function addDocCommentAction(id: string, body: string) {
  return refresh(await addDocComment(await getCurrentEmployee(), id, body));
}

export async function docVersionAction(id: string, version: number) {
  await getCurrentEmployee();
  return loadDocVersion(id, version);
}
