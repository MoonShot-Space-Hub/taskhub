"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { purge, type PurgeKind } from "@/server/purge";
import { loadToolsTeamId } from "@/server/tool-queries";

/**
 * Delete forever — Super Admin only, except an archived SOP or Training, which the
 * AI & Automation team may also delete (checked again on the server and in the
 * database either way).
 */
export async function purgeAction(kind: PurgeKind, id: string) {
  const [actor, aiTeamId] = await Promise.all([getCurrentEmployee(), loadToolsTeamId()]);
  const result = await purge(actor, kind, id, aiTeamId);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
