"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { prepareProfilePhoto, removeProfilePhoto, setProfilePhoto } from "@/server/profile-photo";

export async function prepareProfilePhotoAction(input: unknown) {
  return prepareProfilePhoto(await getCurrentEmployee(), input);
}

export async function setProfilePhotoAction(path: unknown) {
  const result = await setProfilePhoto(await getCurrentEmployee(), path);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function removeProfilePhotoAction() {
  const result = await removeProfilePhoto(await getCurrentEmployee());
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
