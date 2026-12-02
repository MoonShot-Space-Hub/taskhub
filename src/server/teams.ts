import "server-only";
import { z } from "zod";
import { canRenameTeams } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";

const renameTeamInput = z.object({
  teamId: z.uuid(),
  name: z.string().trim().min(1, "nameRequired").max(60),
});

export type RenameTeamResult =
  { ok: true; name: string } | { ok: false; error: "notAllowed" | "nameRequired" | "generic" };

/** Super Admin only (`canRenameTeams`) — see its own comment in permissions.ts. */
export async function renameTeam(
  actor: CurrentEmployee,
  raw: z.input<typeof renameTeamInput>,
): Promise<RenameTeamResult> {
  if (!canRenameTeams(actor)) return { ok: false, error: "notAllowed" };
  const parsed = renameTeamInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "nameRequired" };

  const db = createServiceClient(actor.id);
  const { error } = await db
    .from("teams")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.teamId);
  if (error) {
    console.error("Renaming team failed:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true, name: parsed.data.name };
}
