"use server";

import type { Repeat } from "@/lib/tasks/repeat";
import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  acceptRequest,
  askAnotherTeam,
  createGroup,
  declineRequest,
  markRead,
  sendMessage,
  setPinned,
  toggleReaction,
} from "@/server/messages";
import { prepareChatUpload } from "@/server/chat-files";
import {
  addGroupMembers,
  leaveGroup,
  removeGroupMember,
  setGroupAdmin,
  updateGroupInfo,
} from "@/server/groups";
import { createTask } from "@/server/tasks";

export async function sendMessageAction(
  conversationId: string,
  body: string,
  extra: { replyTo?: string | null; mentions?: string[]; file?: unknown } = {},
) {
  const result = await sendMessage(await getCurrentEmployee(), conversationId, body, {
    replyTo: extra.replyTo ?? null,
    mentions: Array.isArray(extra.mentions) ? extra.mentions.slice(0, 50) : [],
    file: extra.file ?? null,
  });
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

/** A one-time upload link for a photo / PDF / voice note in this chat. */
export async function prepareUploadAction(
  conversationId: string,
  file: { name: string; mime: string; size: number },
) {
  return prepareChatUpload(await getCurrentEmployee(), conversationId, file);
}

/** Pin a chat to the top of my list (or unpin). */
export async function setPinnedAction(conversationId: string, pinned: boolean) {
  const result = await setPinned(await getCurrentEmployee(), conversationId, pinned);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function toggleReactionAction(messageId: string, emoji: string) {
  return toggleReaction(await getCurrentEmployee(), messageId, emoji);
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
  repeat?: Repeat;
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

// --- Groups (WhatsApp style) ---------------------------------------------------

export async function addGroupMembersAction(conversationId: string, employeeIds: string[]) {
  const result = await addGroupMembers(await getCurrentEmployee(), conversationId, employeeIds);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function removeGroupMemberAction(conversationId: string, employeeId: string) {
  const result = await removeGroupMember(await getCurrentEmployee(), conversationId, employeeId);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function setGroupAdminAction(conversationId: string, employeeId: string, on: boolean) {
  const result = await setGroupAdmin(await getCurrentEmployee(), conversationId, employeeId, on);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function updateGroupInfoAction(
  conversationId: string,
  input: { title: string; description: string },
) {
  const result = await updateGroupInfo(await getCurrentEmployee(), conversationId, input);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function leaveGroupAction(conversationId: string) {
  const result = await leaveGroup(await getCurrentEmployee(), conversationId);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}
