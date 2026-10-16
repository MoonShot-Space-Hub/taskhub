"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  acceptRequest,
  askAnotherTeam,
  createGroup,
  declineRequest,
  markRead,
  sendMessage,
} from "@/server/messages";
import { createTask } from "@/server/tasks";

export async function sendMessageAction(conversationId: string, body: string) {
  const result = await sendMessage(await getCurrentEmployee(), conversationId, body);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function markReadAction(conversationId: string) {
  await markRead(await getCurrentEmployee(), conversationId);
  revalidatePath("/messages", "layout");
}

export async function createGroupAction(title: string, memberIds: string[]) {
  const result = await createGroup(await getCurrentEmployee(), { title, memberIds });
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function askAnotherTeamAction(
  teamId: string,
  message: string,
  dueDate: string | null,
) {
  const result = await askAnotherTeam(await getCurrentEmployee(), { teamId, message, dueDate });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

type TaskFields = {
  title: string;
  ownerId: string;
  dueDate: string;
  priority?: "low" | "medium" | "high";
  details?: string;
};

export async function acceptRequestAction(approvalId: string, task: TaskFields) {
  const result = await acceptRequest(await getCurrentEmployee(), approvalId, task);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function declineRequestAction(approvalId: string, note: string) {
  const result = await declineRequest(await getCurrentEmployee(), approvalId, note);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** "📌 Make task" on a message. */
export async function makeTaskFromMessageAction(messageId: string, task: TaskFields) {
  const result = await createTask(await getCurrentEmployee(), task, {
    source: "message",
    sourceRef: { message_id: messageId },
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
