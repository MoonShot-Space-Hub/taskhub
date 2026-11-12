"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { decideAiAccess, grantAiAccess, revokeAiAccess } from "@/server/ai-access";

const done = <T extends { ok: boolean }>(result: T) => {
  if (result.ok) revalidatePath("/admin/ai");
  return result;
};

export async function decideAiAccessAction(id: string, approve: boolean, note: string) {
  return done(await decideAiAccess(await getCurrentEmployee(), id, approve, note));
}

export async function grantAiAccessAction(employeeId: string, kind: string) {
  return done(await grantAiAccess(await getCurrentEmployee(), employeeId, kind));
}

export async function revokeAiAccessAction(id: string) {
  return done(await revokeAiAccess(await getCurrentEmployee(), id));
}
