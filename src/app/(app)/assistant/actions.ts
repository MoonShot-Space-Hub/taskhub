"use server";

import { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { requestAiAccess } from "@/server/ai-access";
import { smartFill } from "@/server/ai-smart-create";
import { runAssistant, type ChatTurn } from "@/server/assistant";
import { assignablePeopleAction } from "../tasks/actions";

const turns = z
  .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) }))
  .max(40);

/** One question to the Task Assistant (it reads; it only proposes tasks). */
export async function askAssistantAction(history: ChatTurn[]) {
  const parsed = turns.safeParse(history);
  if (!parsed.success) return { ok: false as const, error: "failed" as const };
  return runAssistant(await getCurrentEmployee(), parsed.data);
}

/** "Sneha reel script Friday high" → a filled New task form (the person still saves). */
export async function smartFillAction(text: string) {
  if (typeof text !== "string") return { ok: false as const, error: "empty" as const };
  const me = await getCurrentEmployee();
  const people = await assignablePeopleAction();
  return smartFill(me, text, people);
}

/** "Ask the Super Admin" for the AI assistant or AI reports. */
export async function requestAiAccessAction(kind: string, reason: string) {
  return requestAiAccess(await getCurrentEmployee(), kind, reason);
}
