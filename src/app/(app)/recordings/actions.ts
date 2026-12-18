"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  archiveRecording,
  attachRecordingPart,
  finishRecording,
  prepareRecordingPart,
  renameRecording,
  retryTranscript,
  shareRecording,
  startRecording,
} from "@/server/recordings";

export async function startRecordingAction(title: string) {
  return startRecording(await getCurrentEmployee(), typeof title === "string" ? title : "");
}

export async function prepareRecordingPartAction(
  recordingId: string,
  part: { partNo: number; mime: string; size: number },
) {
  return prepareRecordingPart(await getCurrentEmployee(), recordingId, part);
}

export async function attachRecordingPartAction(
  recordingId: string,
  part: { partNo: number; mime: string; size: number; path: string; durationSeconds: number },
) {
  return attachRecordingPart(await getCurrentEmployee(), recordingId, part);
}

export async function finishRecordingAction(recordingId: string, title: string | null) {
  const result = await finishRecording(await getCurrentEmployee(), recordingId, title);
  if (result.ok) revalidatePath("/recordings");
  return result;
}

export async function renameRecordingAction(recordingId: string, title: string) {
  const result = await renameRecording(await getCurrentEmployee(), recordingId, title);
  if (result.ok) revalidatePath("/recordings", "layout");
  return result;
}

export async function archiveRecordingAction(recordingId: string) {
  const result = await archiveRecording(await getCurrentEmployee(), recordingId);
  if (result.ok) revalidatePath("/recordings", "layout");
  return result;
}

export async function retryTranscriptAction(recordingId: string) {
  const result = await retryTranscript(await getCurrentEmployee(), recordingId);
  if (result.ok) revalidatePath("/recordings", "layout");
  return result;
}

export async function shareRecordingAction(recordingId: string, chatIds: string[]) {
  return shareRecording(
    await getCurrentEmployee(),
    recordingId,
    Array.isArray(chatIds) ? chatIds : [],
  );
}
