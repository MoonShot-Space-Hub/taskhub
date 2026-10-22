import "server-only";
import { z } from "zod";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import type { DayKind, WorkCalendar } from "@/lib/workdays";

/** Who marks working Saturdays and holidays: HR, Admin & Accounts, Admins, Super Admin. */
export function canEditWorkCalendar(actor: Pick<CurrentEmployee, "accessLevel" | "active">) {
  return actor.active && ["ADMIN", "FOUNDER", "SUPER_ADMIN"].includes(actor.accessLevel);
}

/** Every marked day ("working" / "holiday"; "normal" rows mean the default again). */
export async function loadWorkCalendar(
  db?: ReturnType<typeof createServiceClient>,
): Promise<WorkCalendar> {
  const client = db ?? (await createSessionClient());
  const { data } = await client
    .from("work_calendar")
    .select("day, kind")
    .neq("kind", "normal")
    .limit(5000);
  return Object.fromEntries((data ?? []).map((r) => [r.day as string, r.kind as DayKind]));
}

export async function loadWorkCalendarNotes(): Promise<Record<string, string>> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("work_calendar")
    .select("day, note")
    .neq("kind", "normal")
    .limit(5000);
  return Object.fromEntries((data ?? []).map((r) => [r.day as string, r.note as string]));
}

const dayInput = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["working", "holiday", "normal"]),
  note: z.string().trim().max(120).default(""),
});

export async function setWorkDay(actor: CurrentEmployee, raw: z.input<typeof dayInput>) {
  if (!canEditWorkCalendar(actor)) return { ok: false as const, error: "notAllowed" as const };
  const parsed = dayInput.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: "generic" as const };
  const { error } = await createServiceClient(actor.id)
    .from("work_calendar")
    .upsert({ ...parsed.data, set_by: actor.id }, { onConflict: "day" });
  if (error) console.error("Could not save work day:", error.message);
  return error ? { ok: false as const, error: "generic" as const } : { ok: true as const };
}
