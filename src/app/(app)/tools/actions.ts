"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  archiveTool,
  decideSuggestion,
  decideToolAccess,
  requestToolAccess,
  revealToolLogin,
  saveTool,
  suggestTool,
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

export async function suggestToolAction(input: z.input<typeof suggestInput>) {
  return refresh(await suggestTool(await getCurrentEmployee(), input));
}

export async function decideSuggestionAction(toolId: string, approve: boolean) {
  return refresh(await decideSuggestion(await getCurrentEmployee(), toolId, approve));
}

export async function archiveToolAction(toolId: string) {
  return refresh(await archiveTool(await getCurrentEmployee(), toolId));
}

export async function requestToolAccessAction(toolId: string, reason: string) {
  return refresh(await requestToolAccess(await getCurrentEmployee(), toolId, reason));
}

export async function decideToolAccessAction(
  accessId: string,
  approve: boolean,
  duration: "day" | "week" | "always",
  note: string,
) {
  return refresh(
    await decideToolAccess(await getCurrentEmployee(), accessId, approve, duration, note),
  );
}

/** Not cached, never revalidated: the login goes only to this person, only now. */
export async function revealToolLoginAction(toolId: string) {
  return revealToolLogin(await getCurrentEmployee(), toolId);
}
