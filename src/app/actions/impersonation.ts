"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { endImpersonation, startImpersonation } from "@/server/impersonation";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function startImpersonationAction(targetId: string) {
  return refresh(await startImpersonation(await getCurrentEmployee(), targetId));
}

export async function endImpersonationAction() {
  return refresh(await endImpersonation());
}
