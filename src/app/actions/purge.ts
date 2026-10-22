"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { purge, type PurgeKind } from "@/server/purge";

/** Delete forever (Super Admin only; checked again on the server and in the database). */
export async function purgeAction(kind: PurgeKind, id: string) {
  const result = await purge(await getCurrentEmployee(), kind, id);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
