"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { saveStatsTemplate, setStatsTemplateArchived, type StatsResult } from "@/server/stats";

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
