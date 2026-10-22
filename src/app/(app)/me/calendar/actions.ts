"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { setWorkDay } from "@/server/work-calendar";

export async function setWorkDayAction(input: {
  day: string;
  kind: "working" | "holiday" | "normal";
  note: string;
}) {
  const result = await setWorkDay(await getCurrentEmployee(), input);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
