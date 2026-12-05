import "server-only";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fileBucket, listAllFiles } from "./storage";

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
  const bucket = fileBucket();
  const [{ data, error }, { data: setting }] = await Promise.all([
    db.rpc("storage_usage"),
    db.from("app_settings").select("value").eq("key", "storage_limit_gb").maybeSingle(),
  ]);
  if (error) console.error("Could not read storage usage:", error.message);
  const limit = Number(setting?.value);
  const limitGb = Number.isFinite(limit) && limit > 0 ? limit : 1;
  // Files from before 2026-12-05 stay in Supabase; new ones go to R2 only (owner: "leave
  // what already had in supabase"). No file is in both, so the two lists simply add up.
  const r2 = bucket ? await r2Rows(db, bucket) : [];
  return {
    rows: (
      (data ?? []) as {
        kind: StorageRow["kind"];
        employee_id: string | null;
        files: number;
        bytes: number;
      }[]
    )
      .map((r) => ({
        kind: r.kind,
        employeeId: r.employee_id,
        files: Number(r.files),
        bytes: Number(r.bytes),
      }))
      .concat(r2),
    limitGb,
  };
}

/** Same grouping as the storage_usage() SQL function, from the R2 object list. */
async function r2Rows(
  db: ReturnType<typeof createServiceClient>,
  bucket: NonNullable<ReturnType<typeof fileBucket>>,
): Promise<StorageRow[]> {
  const objects = await listAllFiles(bucket);
  const kindOf = (key: string): StorageRow["kind"] =>
    key.startsWith("notes/")
      ? "notes"
      : key.startsWith("sops/")
        ? "sops"
        : key.startsWith("trainings/")
          ? "trainings"
          : "chat";
  // Who uploaded each chat / task file (from the files table, by path).
  const chatPaths = objects.filter((o) => kindOf(o.key) === "chat").map((o) => o.key);
  const uploader = new Map<string, string>();
  for (let i = 0; i < chatPaths.length; i += 100) {
    const { data, error } = await db
      .from("files")
      .select("storage_path, uploaded_by, created_at")
      .in("storage_path", chatPaths.slice(i, i + 100))
      .order("created_at");
    if (error) console.error("Could not read file owners:", error.message);
    for (const f of data ?? [])
      if (f.storage_path && !uploader.has(f.storage_path))
        uploader.set(f.storage_path, f.uploaded_by as string);
  }
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const groups = new Map<string, StorageRow>();
  for (const o of objects) {
    const kind = kindOf(o.key);
    const second = o.key.split("/")[1] ?? "";
    const employeeId =
      kind === "notes"
        ? UUID.test(second)
          ? second
          : null
        : kind === "chat"
          ? (uploader.get(o.key) ?? null)
          : null;
    const id = `${kind}|${employeeId ?? ""}`;
    const row = groups.get(id) ?? { kind, employeeId, files: 0, bytes: 0 };
    row.files += 1;
    row.bytes += o.size;
    groups.set(id, row);
  }
  return [...groups.values()];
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
