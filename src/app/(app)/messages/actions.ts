"use server";

import type { Repeat } from "@/lib/tasks/repeat";
import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  acceptRequest,
  askAnotherTeam,
  createGroup,
  declineRequest,
  markDelivered,
  markRead,
  pinChatMessage,
  sendMessage,
  setPinned,
  toggleReaction,
} from "@/server/messages";
import { prepareChatUpload } from "@/server/chat-files";
import {
  deleteForEveryone,
  editMessage,
  forwardMessage,
  hideForMe,
  searchMessages,
  deleteChatForMe,
  setArchived,
  setGroupPhoto,
  setMarkedUnread,
  setMuted,
  toggleStar,
} from "@/server/chat-extras";
import { loadLinkPreview } from "@/server/link-preview";
import {
  loadMessagesPage,
  loadMyConversations,
  loadQuotedMessages,
} from "@/server/message-queries";
import { createPoll, votePoll } from "@/server/polls";
import { canSubmitStats } from "@/lib/stats";
import { loadSubmittableStatsTemplates, submitStats } from "@/server/stats";
import {
  addGroupMembers,
  leaveGroup,
  removeGroupMember,
  setGroupAdmin,
  setGroupAdminsOnly,
  setGroupArchived,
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

/** Messages quoted from another chat ("Reply privately" from a group), read with my
 *  own access — a quote from a chat I'm not in comes back empty. */
export async function loadQuotedMessagesAction(ids: string[]) {
  await getCurrentEmployee();
  return loadQuotedMessages(Array.isArray(ids) ? ids : []);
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

/**
 * Marks a chat read. refreshList: also redraw the chat list and unread badge (heavy: the
 * open chat asks for it at most every 15 s, not for every incoming message).
 */
export async function markReadAction(conversationId: string, refreshList = true) {
  await markRead(await getCurrentEmployee(), conversationId);
  if (refreshList) revalidatePath("/messages", "layout");
}

/**
 * "Delivered": my own client genuinely received this message, live. Called very
 * often (every incoming message, everywhere), so — unlike markReadAction — this
 * never revalidates the chat list itself; it picks up a delivered tick on its own
 * next poll, the same latency it already accepts for everything else it shows.
 */
export async function markDeliveredAction(conversationId: string) {
  await markDelivered(await getCurrentEmployee(), conversationId);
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

/** Pin one message at the top of the chat for everyone (or take the pin away). */
export async function pinChatMessageAction(conversationId: string, messageId: string | null) {
  const result = await pinChatMessage(await getCurrentEmployee(), conversationId, messageId);
  if (result.ok) revalidatePath(`/messages/${conversationId}`);
  return result;
}

/** "Mark as unread" in my chat list (or mark it read again). */
export async function setMarkedUnreadAction(conversationId: string, on: boolean) {
  const employee = await getCurrentEmployee();
  const result = on
    ? await setMarkedUnread(employee, conversationId, true)
    : await markRead(employee, conversationId).then(() => ({ ok: true as const }));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** "Only admins can send messages" in a group. */
export async function setGroupAdminsOnlyAction(conversationId: string, on: boolean) {
  const result = await setGroupAdminsOnly(await getCurrentEmployee(), conversationId, on);
  if (result.ok) revalidatePath(`/messages/${conversationId}`, "layout");
  return result;
}

export async function setGroupArchivedAction(conversationId: string, archived: boolean) {
  const result = await setGroupArchived(await getCurrentEmployee(), conversationId, archived);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

// --- More WhatsApp: forward, star, edit, hide, mute, archive, photo, search ----------

export async function forwardMessageAction(messageId: string, targetIds: string[]) {
  const result = await forwardMessage(await getCurrentEmployee(), messageId, targetIds);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function toggleStarAction(messageId: string) {
  const result = await toggleStar(await getCurrentEmployee(), messageId);
  if (result.ok) revalidatePath("/messages/starred");
  return result;
}

export async function editMessageAction(messageId: string, body: string) {
  return editMessage(await getCurrentEmployee(), messageId, body);
}

export async function deleteForEveryoneAction(messageId: string) {
  const result = await deleteForEveryone(await getCurrentEmployee(), messageId);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function hideForMeAction(messageId: string) {
  const result = await hideForMe(await getCurrentEmployee(), messageId);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function setMutedAction(
  conversationId: string,
  mute: "8h" | "week" | "always" | null,
) {
  const result = await setMuted(await getCurrentEmployee(), conversationId, mute);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function deleteChatForMeAction(conversationId: string) {
  const result = await deleteChatForMe(await getCurrentEmployee(), conversationId);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function setArchivedAction(conversationId: string, on: boolean) {
  const result = await setArchived(await getCurrentEmployee(), conversationId, on);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function setGroupPhotoAction(conversationId: string, file: unknown) {
  const result = await setGroupPhoto(await getCurrentEmployee(), conversationId, file);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function searchMessagesAction(query: string) {
  await getCurrentEmployee();
  return searchMessages(query);
}

/** My chats (for "Forward to…"). */
export async function myChatsAction() {
  await getCurrentEmployee();
  return (await loadMyConversations()).map((c) => ({
    id: c.id,
    kind: c.kind,
    title: c.title,
    teamId: c.teamId,
    otherEmployeeId: c.otherEmployeeId,
  }));
}

// The open chat's check for new messages is a plain GET: /api/chats/<id>/latest.

/** "Create a poll" in a chat: a question + 2-10 options. */
export async function createPollAction(
  conversationId: string,
  question: string,
  options: string[],
  multiple: boolean,
) {
  const result = await createPoll(
    await getCurrentEmployee(),
    conversationId,
    question,
    options,
    multiple,
  );
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

export async function votePollAction(pollId: string, optionId: string) {
  return votePoll(await getCurrentEmployee(), pollId, optionId);
}

/** "Submit Stats": against a team's current reporting template — the chat's own team,
 * or (in a chat that isn't tied to one) whichever team the submitter picked. */
export async function submitStatsAction(conversationId: string, raw: unknown) {
  const result = await submitStats(await getCurrentEmployee(), conversationId, raw);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

/** A team's active templates, for the "Team" picker in a chat that isn't tied to one
 * team (a custom group, "All HODs") — only for a team the caller may submit for. */
export async function loadStatsTemplateForTeamAction(teamId: string) {
  const me = await getCurrentEmployee();
  if (!canSubmitStats(me, teamId)) return [];
  return loadSubmittableStatsTemplates(me, teamId);
}

/** A pasted link's title / description / image, cached a week (link_previews). */
export async function loadLinkPreviewAction(url: string) {
  await getCurrentEmployee();
  return loadLinkPreview(url);
}

/** "Load earlier messages": the page before the oldest one on screen (RLS decides). */
export async function loadOlderMessagesAction(conversationId: string, before: string) {
  await getCurrentEmployee();
  if (!/^[0-9a-f-]{36}$/i.test(conversationId) || Number.isNaN(Date.parse(before))) {
    return { messages: [], hasOlder: false, failed: true };
  }
  return loadMessagesPage(conversationId, before);
}
