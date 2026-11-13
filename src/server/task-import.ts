import "server-only";
import { randomUUID } from "node:crypto";
import { istDate } from "@/lib/dates";
import { canAssignTo } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { validateTaskImport, type ImportError, type ImportTask } from "@/lib/task-import";
import { readXlsx } from "@/lib/xlsx-read";
import { notify } from "./notify";
import { loadPeopleFacts } from "./people-facts";
import { createTask } from "./tasks";

/**
 * Bulk task import (Version 2.9): read the "Tasks" sheet, check every row against the
 * same rules as Add task (who I may give tasks to, date not in the past); if anything
 * is wrong nothing is created. Each task is then made with createTask (history, alerts).
 */

export const MAX_IMPORT_BYTES = 1024 * 1024;

export type ImportCheck =
  | { ok: true; tasks: ImportTask[] }
  | { ok: false; errors: ImportError[] }
  | { ok: false; file: "notExcel" | "tooBig" };

export async function checkTaskImport(
  actor: CurrentEmployee,
  bytes: Uint8Array,
): Promise<ImportCheck> {
  if (bytes.length > MAX_IMPORT_BYTES) return { ok: false, file: "tooBig" };
  let rows;
  try {
    rows = readXlsx(bytes, "Tasks");
  } catch {
    return { ok: false, file: "notExcel" };
  }
  const db = createServiceClient(actor.id);
  const people = await fetchAll<{ id: string; name: string; email: string }>((from, to) =>
    db
      .from("employees")
      .select("id, name, email")
      .eq("active", true)
      .eq("is_hidden", false)
      .order("id")
      .range(from, to),
  );
  const byEmail = new Map(people.map((p) => [p.email.trim().toLowerCase(), p]));
  const facts = await loadPeopleFacts(
    db,
    people.map((p) => p.id),
  );
  const checked = validateTaskImport(rows, {
    today: istDate(),
    findPerson: (email) => {
      const p = byEmail.get(email);
      return p ? { id: p.id, name: p.name } : null;
    },
    canAssign: (id) => {
      const person = facts.get(id);
      return !!person && canAssignTo(actor, person);
    },
  });
  if (!checked.ok) return checked;

  // Same task already in MV Connect (e.g. the file uploaded twice): don't make it again.
  const { data: existing } = await db
    .from("tasks")
    .select("code, title, owner_id, due_date")
    .in("owner_id", [...new Set(checked.tasks.map((t) => t.ownerId))])
    .in("due_date", [...new Set(checked.tasks.map((t) => t.dueDate))])
    .neq("status", "cancelled");
  const key = (title: string, owner: string, due: string) =>
    `${title.trim().toLowerCase()}|${owner}|${due}`;
  const codes = new Map(
    (existing ?? []).map((t) => [
      key(t.title as string, t.owner_id as string, t.due_date as string),
      t.code as string,
    ]),
  );
  const errors = checked.tasks.flatMap((t) => {
    const code = codes.get(key(t.title, t.ownerId, t.dueDate));
    return code
      ? [{ row: t.row, column: "What", problem: "alreadyExists" as const, value: code }]
      : [];
  });
  return errors.length ? { ok: false, errors } : checked;
}

export type ImportRun =
  | { ok: true; created: string[]; failed: { row: number; error: string }[] }
  | Exclude<ImportCheck, { ok: true }>;

/** Checks again (the file may have changed), then makes every task. */
export async function runTaskImport(actor: CurrentEmployee, bytes: Uint8Array): Promise<ImportRun> {
  const check = await checkTaskImport(actor, bytes);
  if (!check.ok) return check;
  const batch = randomUUID();
  const created: string[] = [];
  const failed: { row: number; error: string }[] = [];
  for (const task of check.tasks) {
    const result = await createTask(
      actor,
      {
        title: task.title,
        ownerId: task.ownerId,
        dueDate: task.dueDate,
        priority: task.priority,
        details: task.details,
      },
      { source: "app", sourceRef: { import: batch }, quiet: true },
    );
    if (result.ok) created.push(result.code ?? "");
    else failed.push({ row: task.row, error: result.error });
  }
  // One alert per person ("12 tasks imported for you"), not one per row.
  const failedRows = new Set(failed.map((f) => f.row));
  const perOwner = new Map<string, number>();
  for (const task of check.tasks)
    if (!failedRows.has(task.row))
      perOwner.set(task.ownerId, (perOwner.get(task.ownerId) ?? 0) + 1);
  await notify(
    createServiceClient(actor.id),
    actor.id,
    [...perOwner].map(([to, count]) => ({
      to,
      kind: "tasks_imported" as const,
      link: "/tasks",
      params: { from: actor.name, count: String(count) },
    })),
  );
  return { ok: true, created, failed };
}
