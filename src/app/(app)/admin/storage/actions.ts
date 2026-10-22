"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { setStorageLimit } from "@/server/storage-usage";

export async function setStorageLimitAction(gb: number) {
  const result = await setStorageLimit(await getCurrentEmployee(), gb);
  if (result.ok) revalidatePath("/admin/storage");
  return result;
}
