"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import {
  reviewerSaveStats,
  saveLeadAllotments,
  saveStatsTemplate,
  setStatsDayApproved,
  setStatsLeave,
  setStatsTemplateArchived,
  type StatsResult,
} from "@/server/stats";

function refreshStats() {
  revalidatePath("/stats/review");
  revalidatePath("/stats/template");
  revalidatePath("/");
}

/** Saves one of a team's templates as a new version; `templateId: null` makes a new
 * template for the team. Returns the template's id. */
export async function saveStatsTemplateAction(
  teamId: string,
  templateId: string | null,
  raw: unknown,
): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await saveStatsTemplate(me, teamId, templateId, raw);
  if (result.ok) revalidatePath("/stats/template");
  return result;
}

/** Archives (hides from Submit Stats) or restores one template — never deletes it. */
export async function setStatsTemplateArchivedAction(
  templateId: string,
  archived: boolean,
): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await setStatsTemplateArchived(me, templateId, archived);
  if (result.ok) revalidatePath("/stats/template");
  return result;
}

/** Leads given to each caller for an event template (the team's HOD / Super Admin). */
export async function saveLeadAllotmentsAction(
  templateId: string,
  entries: { employeeId: string; leads: number }[],
): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await saveLeadAllotments(me, templateId, entries);
  if (result.ok) refreshStats();
  return result;
}

/** The HOD corrects or fills in one caller's numbers for a day, before approving it. */
export async function reviewerSaveStatsAction(raw: unknown): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await reviewerSaveStats(me, raw);
  if (result.ok) refreshStats();
  return result;
}

/** Marks a caller "On leave" for a day, or takes it back. */
export async function setStatsLeaveAction(
  teamId: string,
  employeeId: string,
  date: string,
  onLeave: boolean,
): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await setStatsLeave(me, teamId, employeeId, date, onLeave);
  if (result.ok) refreshStats();
  return result;
}

/** Approves a day (shares it with Management) or reopens it for changes. */
export async function setStatsDayApprovedAction(
  templateId: string,
  date: string,
  approve: boolean,
): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await setStatsDayApproved(me, templateId, date, approve);
  if (result.ok) refreshStats();
  return result;
}
