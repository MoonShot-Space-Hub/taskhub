"use server";

import { getCurrentEmployee } from "@/lib/session";
import { noteAppOpened } from "@/server/team-usage";

/** Called by the installed app (once a day per device). */
export async function noteAppOpenedAction() {
  await noteAppOpened(await getCurrentEmployee());
}
