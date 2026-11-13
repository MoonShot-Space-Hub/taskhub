"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { addPoster, removePoster } from "@/server/announcements";

export async function addPosterAction(employeeId: string) {
  const result = await addPoster(await getCurrentEmployee(), employeeId);
  if (result.ok) revalidatePath("/admin/announcements");
  return result;
}

export async function removePosterAction(posterId: string) {
  const result = await removePoster(await getCurrentEmployee(), posterId);
  if (result.ok) revalidatePath("/admin/announcements");
  return result;
}
