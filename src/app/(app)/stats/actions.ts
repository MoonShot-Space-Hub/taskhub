"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { saveStatsTemplate, type StatsResult } from "@/server/stats";

export async function saveStatsTemplateAction(teamId: string, raw: unknown): Promise<StatsResult> {
  const me = await getCurrentEmployee();
  const result = await saveStatsTemplate(me, teamId, raw);
  if (result.ok) revalidatePath("/stats/template");
  return result;
}
