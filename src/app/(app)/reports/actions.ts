"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { createAiReport } from "@/server/ai-reports";

/** Ask the AI to write a report (numbers from the tasks; the AI writes the words). */
export async function createAiReportAction(input: {
  scope: string;
  teamId: string;
  period: string;
}) {
  const result = await createAiReport(await getCurrentEmployee(), input);
  if (result.ok) revalidatePath("/reports");
  return result;
}
