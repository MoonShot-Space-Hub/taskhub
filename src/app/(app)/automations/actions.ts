"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import { changeAutomation, saveAutomation, type automationInput } from "@/server/automations";

export async function saveAutomationAction(input: z.input<typeof automationInput>) {
  const result = await saveAutomation(await getCurrentEmployee(), input);
  if (result.ok) revalidatePath("/automations");
  return result;
}

export async function changeAutomationAction(
  id: string,
  change: { enabled?: boolean; archived?: boolean },
) {
  const result = await changeAutomation(await getCurrentEmployee(), id, change);
  if (result.ok) revalidatePath("/automations");
  return result;
}
