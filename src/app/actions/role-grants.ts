"use server";

import { revalidatePath } from "next/cache";
import type { AccessLevel } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { setRoleGrants, switchMyAccessLevel } from "@/server/role-grants";

export async function setRoleGrantsAction(targetId: string, levels: unknown) {
  const actor = await getCurrentEmployee();
  const result = await setRoleGrants(actor, targetId, levels);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function switchMyAccessLevelAction(level: AccessLevel) {
  const result = await switchMyAccessLevel(level);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
