"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  cancelMeeting,
  createMeeting,
  markAttendance,
  respondToMeeting,
  saveMeetingNotes,
  type meetingInput,
} from "@/server/meetings";
import { cancelReminder, createReminder, type reminderInput } from "@/server/reminders";
import { addRoutineItem, stopRoutineItem, tickRoutine, type routineInput } from "@/server/routine";
import type { z } from "zod";

/** Routine, reminders and meetings (Home, Routine page, Calendar). */

function refresh<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function tickRoutineAction(itemId: string, done: boolean) {
  return refresh(await tickRoutine(await getCurrentEmployee(), itemId, done));
}

export async function addRoutineItemAction(input: z.input<typeof routineInput>) {
  return refresh(await addRoutineItem(await getCurrentEmployee(), input));
}

export async function stopRoutineItemAction(itemId: string) {
  return refresh(await stopRoutineItem(await getCurrentEmployee(), itemId));
}

export async function createReminderAction(input: z.input<typeof reminderInput>) {
  return refresh(await createReminder(await getCurrentEmployee(), input));
}

export async function cancelReminderAction(id: string) {
  return refresh(await cancelReminder(await getCurrentEmployee(), id));
}

export async function createMeetingAction(input: z.input<typeof meetingInput>) {
  return refresh(await createMeeting(await getCurrentEmployee(), input));
}

export async function respondToMeetingAction(meetingId: string, response: string) {
  return refresh(await respondToMeeting(await getCurrentEmployee(), meetingId, response));
}

export async function cancelMeetingAction(meetingId: string) {
  return refresh(await cancelMeeting(await getCurrentEmployee(), meetingId));
}

export async function saveMeetingNotesAction(meetingId: string, notes: string) {
  return refresh(await saveMeetingNotes(await getCurrentEmployee(), meetingId, notes));
}

/** Training: the Super Admin marks one person attended / absent / not marked. */
export async function markAttendanceAction(
  meetingId: string,
  employeeId: string,
  attended: boolean | null,
) {
  return refresh(await markAttendance(await getCurrentEmployee(), meetingId, employeeId, attended));
}
