import "server-only";
import { randomUUID } from "node:crypto";
import { istDate } from "@/lib/dates";
import { canAssignTo } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { validateTaskImport, type ImportError, type ImportTask } from "@/lib/task-import";
import { readXlsx } from "@/lib/xlsx-read";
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
  return validateTaskImport(rows, {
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
      { source: "app", sourceRef: { import: batch } },
    );
    if (result.ok) created.push(result.code ?? "");
    else failed.push({ row: task.row, error: result.error });
  }
  return { ok: true, created, failed };
}
