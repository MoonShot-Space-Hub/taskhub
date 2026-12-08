"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  archivePeopleGroup,
  createPeopleGroup,
  loadPeopleGroups,
  renamePeopleGroup,
  setPeopleGroupMembers,
} from "@/server/people-groups";
import {
  addTrainingLink,
  assignTraining,
  attachStepImages,
  attachTrainingFile,
  attachTrainingPdf,
  clearTrainingPdf,
  completeTraining,
  prepareDocImage,
  prepareStepImage,
  prepareTrainingAttachment,
  prepareTrainingPdf,
  removeTrainingAssignment,
  removeTrainingAttachment,
  reorderTrainingAttachments,
  saveTraining,
  setTrainingArchived,
  type assignInput,
  type trainingInput,
} from "@/server/trainings";

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/trainings");
  return result;
}

export async function saveTrainingAction(input: z.input<typeof trainingInput>) {
  return refresh(await saveTraining(await getCurrentEmployee(), input));
}

export async function setTrainingArchivedAction(id: string, archived: boolean) {
  return refresh(await setTrainingArchived(await getCurrentEmployee(), id, archived));
}

export async function prepareTrainingPdfAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareTrainingPdf(await getCurrentEmployee(), id, file);
}

export async function attachTrainingPdfAction(id: string, file: { path: string; name: string }) {
  return refresh(await attachTrainingPdf(await getCurrentEmployee(), id, file));
}

export async function clearTrainingPdfAction(id: string) {
  return refresh(await clearTrainingPdf(await getCurrentEmployee(), id));
}

export async function prepareTrainingAttachmentAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareTrainingAttachment(await getCurrentEmployee(), id, file);
}

export async function attachTrainingFileAction(
  id: string,
  file: { path: string; name: string; mime: string; size: number },
) {
  return refresh(await attachTrainingFile(await getCurrentEmployee(), id, file));
}

export async function addTrainingLinkAction(id: string, link: { label: string; url: string }) {
  return refresh(await addTrainingLink(await getCurrentEmployee(), id, link));
}

export async function removeTrainingAttachmentAction(id: string, attachmentId: string) {
  return refresh(await removeTrainingAttachment(await getCurrentEmployee(), id, attachmentId));
}

export async function reorderTrainingAttachmentsAction(id: string, orderedIds: string[]) {
  return refresh(await reorderTrainingAttachments(await getCurrentEmployee(), id, orderedIds));
}

export async function prepareStepImageAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareStepImage(await getCurrentEmployee(), id, file);
}

export async function attachStepImagesAction(
  id: string,
  images: { sectionIndex: number; index: number; path: string }[],
) {
  return refresh(await attachStepImages(await getCurrentEmployee(), id, images));
}

/** A one-time upload link for a picture inserted anywhere in the document editor. */
export async function prepareDocImageAction(
  id: string,
  file: { name: string; size: number; mime: string },
) {
  return prepareDocImage(await getCurrentEmployee(), id, file);
}

export async function assignTrainingAction(input: z.input<typeof assignInput>) {
  return refresh(await assignTraining(await getCurrentEmployee(), input));
}

export async function removeTrainingAssignmentAction(assignmentId: string) {
  return refresh(await removeTrainingAssignment(await getCurrentEmployee(), assignmentId));
}

export async function completeTrainingAction(trainingId: string) {
  return refresh(await completeTraining(await getCurrentEmployee(), trainingId));
}

export async function loadPeopleGroupsAction() {
  return loadPeopleGroups(await getCurrentEmployee());
}

export async function createPeopleGroupAction(name: string, memberIds: string[]) {
  return refresh(await createPeopleGroup(await getCurrentEmployee(), name, memberIds));
}

export async function renamePeopleGroupAction(groupId: string, name: string) {
  return refresh(await renamePeopleGroup(await getCurrentEmployee(), groupId, name));
}

export async function setPeopleGroupMembersAction(groupId: string, memberIds: string[]) {
  return refresh(await setPeopleGroupMembers(await getCurrentEmployee(), groupId, memberIds));
}

export async function archivePeopleGroupAction(groupId: string) {
  return refresh(await archivePeopleGroup(await getCurrentEmployee(), groupId));
}
