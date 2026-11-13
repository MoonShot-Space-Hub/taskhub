"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { MAX_IMPORT_BYTES, checkTaskImport, runTaskImport } from "@/server/task-import";

async function fileBytes(form: FormData): Promise<Uint8Array | null> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_IMPORT_BYTES) return new Uint8Array(MAX_IMPORT_BYTES + 1);
  return new Uint8Array(await file.arrayBuffer());
}

/** Step 1: check the sheet and show what would be created (nothing is saved). */
export async function checkImportAction(form: FormData) {
  const bytes = await fileBytes(form);
  if (!bytes) return { ok: false as const, file: "notExcel" as const };
  return checkTaskImport(await getCurrentEmployee(), bytes);
}

/** Step 2: the person confirmed — check again and create the tasks. */
export async function runImportAction(form: FormData) {
  const bytes = await fileBytes(form);
  if (!bytes) return { ok: false as const, file: "notExcel" as const };
  const result = await runTaskImport(await getCurrentEmployee(), bytes);
  if (result.ok) revalidatePath("/tasks");
  return result;
}
