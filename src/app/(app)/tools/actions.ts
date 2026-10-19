"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  archiveAccount,
  archiveTool,
  decideSuggestion,
  decideToolAccess,
  requestToolAccess,
  restoreAccount,
  restoreTool,
  revealAccountLogin,
  revokeToolAccess,
  saveAccount,
  saveTool,
  setSubscription,
  suggestTool,
  type Subscription,
  type accountInput,
  type suggestInput,
  type toolInput,
} from "@/server/tools";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function saveToolAction(input: z.input<typeof toolInput>) {
  return refresh(await saveTool(await getCurrentEmployee(), input));
}

export async function saveAccountAction(input: z.input<typeof accountInput>) {
  return refresh(await saveAccount(await getCurrentEmployee(), input));
}

export async function archiveAccountAction(accountId: string) {
  return refresh(await archiveAccount(await getCurrentEmployee(), accountId));
}

export async function suggestToolAction(input: z.input<typeof suggestInput>) {
  return refresh(await suggestTool(await getCurrentEmployee(), input));
}

export async function decideSuggestionAction(toolId: string, approve: boolean) {
  return refresh(await decideSuggestion(await getCurrentEmployee(), toolId, approve));
}

export async function archiveToolAction(toolId: string) {
  return refresh(await archiveTool(await getCurrentEmployee(), toolId));
}

export async function setSubscriptionAction(accountId: string, status: Subscription, note: string) {
  return refresh(await setSubscription(await getCurrentEmployee(), accountId, status, note));
}

export async function restoreAccountAction(accountId: string) {
  return refresh(await restoreAccount(await getCurrentEmployee(), accountId));
}

export async function restoreToolAction(toolId: string) {
  return refresh(await restoreTool(await getCurrentEmployee(), toolId));
}

export async function requestToolAccessAction(toolId: string, reason: string) {
  return refresh(await requestToolAccess(await getCurrentEmployee(), toolId, reason));
}

export async function decideToolAccessAction(accessId: string, approve: boolean, note: string) {
  return refresh(await decideToolAccess(await getCurrentEmployee(), accessId, approve, note));
}

export async function revokeToolAccessAction(accessId: string) {
  return refresh(await revokeToolAccess(await getCurrentEmployee(), accessId));
}

/** Not cached, never revalidated: the login goes only to this person, only now. */
export async function revealAccountLoginAction(accountId: string) {
  return revealAccountLogin(await getCurrentEmployee(), accountId);
}
