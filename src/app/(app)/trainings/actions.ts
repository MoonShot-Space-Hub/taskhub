"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getCurrentEmployee } from "@/lib/session";
import {
  assignTraining,
  attachStepImages,
  attachTrainingPdf,
  completeTraining,
  prepareDocImage,
  prepareStepImage,
  prepareTrainingPdf,
  removeTrainingAssignment,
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
