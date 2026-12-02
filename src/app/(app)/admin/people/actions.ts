"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { savePerson, type PersonInput, type PersonResult } from "@/server/people";
import { renameTeam, type RenameTeamResult } from "@/server/teams";

export async function savePersonAction(input: PersonInput): Promise<PersonResult> {
  const actor = await getCurrentEmployee();
  const result = await savePerson(actor, input);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function renameTeamAction(teamId: string, name: string): Promise<RenameTeamResult> {
  const actor = await getCurrentEmployee();
  const result = await renameTeam(actor, { teamId, name });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
