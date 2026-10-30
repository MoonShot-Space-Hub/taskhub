"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  type itemInput,
  loadItemHistory,
  moveItem,
  saveItem,
  saveTrackerSetup,
  setItemArchived,
  type ItemHistory,
} from "@/server/trackers";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/trackers", "layout");
  return result;
}

export async function saveItemAction(input: z.input<typeof itemInput>) {
  return refresh(await saveItem(await getCurrentEmployee(), input));
}

export async function moveItemAction(itemId: string, stage: string) {
  return refresh(await moveItem(await getCurrentEmployee(), itemId, stage));
}

export async function setItemArchivedAction(itemId: string, archived: boolean) {
  return refresh(await setItemArchived(await getCurrentEmployee(), itemId, archived));
}

export async function itemHistoryAction(itemId: string): Promise<ItemHistory> {
  await getCurrentEmployee();
  return loadItemHistory(itemId);
}

export async function saveTrackerSetupAction(
  trackerId: string,
  setup: { name: string; stages: unknown; fields: unknown },
) {
  return refresh(await saveTrackerSetup(await getCurrentEmployee(), trackerId, setup));
}
