import "server-only";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";

/** Space used by files (chat, notes / recordings, SOP PDFs, trainings) — Super Admin only. */

export type StorageRow = {
  kind: "chat" | "notes" | "sops" | "trainings";
  employeeId: string | null;
  files: number;
  bytes: number;
};

export async function loadStorageUsage(
  me: CurrentEmployee,
): Promise<{ rows: StorageRow[]; limitGb: number } | null> {
  if (!me.active || me.accessLevel !== "SUPER_ADMIN") return null;
  const db = createServiceClient(me.id);
  const [{ data, error }, { data: setting }] = await Promise.all([
    db.rpc("storage_usage"),
    db.from("app_settings").select("value").eq("key", "storage_limit_gb").maybeSingle(),
  ]);
  if (error) console.error("Could not read storage usage:", error.message);
  const limit = Number(setting?.value);
  return {
    rows: (
      (data ?? []) as {
        kind: StorageRow["kind"];
        employee_id: string | null;
        files: number;
        bytes: number;
      }[]
    ).map((r) => ({
      kind: r.kind,
      employeeId: r.employee_id,
      files: Number(r.files),
      bytes: Number(r.bytes),
    })),
    limitGb: Number.isFinite(limit) && limit > 0 ? limit : 1,
  };
}

/** The plan size shown as "of N GB" (Supabase Free = 1, Pro = 100). */
export async function setStorageLimit(me: CurrentEmployee, gb: number) {
  if (!me.active || me.accessLevel !== "SUPER_ADMIN") return { ok: false as const };
  if (!Number.isFinite(gb) || gb <= 0 || gb > 100000) return { ok: false as const };
  const { error } = await createServiceClient(me.id)
    .from("app_settings")
    .upsert({ key: "storage_limit_gb", value: gb, updated_by: me.id }, { onConflict: "key" });
  return { ok: !error };
}
