"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/session";
import {
  markAllNotificationsRead,
  openNotification,
  removeDevice,
  saveDevice,
} from "@/server/alerts";
import { sendTestAlert } from "@/server/notify";

export async function openNotificationAction(id: string) {
  const link = await openNotification(await getCurrentEmployee(), id);
  revalidatePath("/", "layout");
  redirect(link ?? "/notifications");
}

export async function markAllReadAction() {
  await markAllNotificationsRead(await getCurrentEmployee());
  revalidatePath("/", "layout");
}

export async function saveDeviceAction(subscription: unknown) {
  const userAgent = (await headers()).get("user-agent") ?? "";
  return saveDevice(await getCurrentEmployee(), subscription, userAgent);
}

export async function removeDeviceAction(endpoint: string) {
  await removeDevice(await getCurrentEmployee(), endpoint);
}

export async function sendTestAlertAction() {
  const me = await getCurrentEmployee();
  return sendTestAlert(me.id, me.language);
}
