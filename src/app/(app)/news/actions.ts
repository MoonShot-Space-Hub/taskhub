"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { addUpdateItem, removeUpdateItem } from "@/server/updates";

export async function addUpdateItemAction(raw: unknown) {
  const result = await addUpdateItem(await getCurrentEmployee(), raw);
  if (result.ok) revalidatePath("/news");
  return result;
}

export async function removeUpdateItemAction(id: string) {
  const result = await removeUpdateItem(await getCurrentEmployee(), id);
  if (result.ok) revalidatePath("/news");
  return result;
}
