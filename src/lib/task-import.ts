import { addDays } from "./dates";

/**
 * Bulk task import (Version 2.9): one row per task in an Excel sheet. Everything is
 * checked first; if ANY row is wrong nothing is imported (owner, 2026-11-13) and each
 * problem names the Excel row and column to fix.
 */

export const IMPORT_COLUMNS = [
  { key: "title", header: "What", required: true },
  { key: "email", header: "Who (email)", required: true },
  { key: "due", header: "By when (DD-MM-YYYY)", required: true },
  { key: "priority", header: "Priority", required: false },
  { key: "details", header: "Details", required: false },
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number]["key"];

export const MAX_IMPORT_ROWS = 300;
const MAX_DAYS_AHEAD = 730;

export type ImportCell = string | number | null;
export type ImportProblem =
  | "missingColumn"
  | "unknownColumn"
  | "required"
  | "unknownPerson"
  | "notAllowed"
  | "badDate"
  | "datePast"
  | "dateTooFar"
  | "badPriority"
  | "tooLong"
  | "duplicate"
  | "alreadyExists"
  | "tooManyRows"
  | "noRows";
export type ImportError = {
  /** Excel row number (1 = the header row); 0 = the whole sheet. */
  row: number;
  /** Column header as shown in the sample sheet, or "" for the whole sheet. */
  column: string;
  problem: ImportProblem;
  value?: string;
};
export type ImportTask = {
  row: number;
  title: string;
  ownerId: string;
  ownerName: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  details: string;
};

/** "Who (email)" / "who" / " WHO " → "who". */
const normal = (h: string) =>
  h
    .replace(/\(.*?\)/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const text = (cell: ImportCell | undefined) =>
  cell === null || cell === undefined ? "" : String(cell).trim();

/** Excel date number, 2026-11-20, 20-11-2026, 20/11/2026 or 20.11.2026 → "2026-11-20". */
export function importDate(cell: ImportCell | undefined): string | null {
  if (typeof cell === "number" && Number.isFinite(cell)) {
    if (cell < 1 || cell > 2_958_465) return null;
    // Excel counts days from 1899-12-30 (1970-01-01 is day 25569).
    return new Date(Math.round((cell - 25569) * 86_400_000)).toISOString().slice(0, 10);
  }
  const s = text(cell);
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s)))
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === iso ? iso : null;
}

function importPriority(cell: ImportCell | undefined): ImportTask["priority"] | null {
  const p = text(cell).toLowerCase();
  if (p === "") return "medium";
  return p === "low" || p === "medium" || p === "high" ? p : null;
}

export function validateTaskImport(
  rows: ImportCell[][],
  ctx: {
    today: string;
    findPerson: (email: string) => { id: string; name: string } | null;
    canAssign: (personId: string) => boolean;
  },
): { ok: true; tasks: ImportTask[] } | { ok: false; errors: ImportError[] } {
  const errors: ImportError[] = [];
  const header = (rows[0] ?? []).map((h) => text(h));

  // 1. The header row must have exactly the sample's columns (any order).
  const position = new Map<ImportColumn, number>();
  header.forEach((h, i) => {
    if (!h) return;
    const col = IMPORT_COLUMNS.find((c) => normal(c.header) === normal(h));
    if (!col) errors.push({ row: 1, column: h, problem: "unknownColumn" });
    else position.set(col.key, i);
  });
  for (const col of IMPORT_COLUMNS)
    if (!position.has(col.key))
      errors.push({ row: 1, column: col.header, problem: "missingColumn" });
  if (errors.length) return { ok: false, errors };

  const at = (row: ImportCell[], key: ImportColumn) => row[position.get(key)!];
  const body = rows
    .map((cells, i) => ({ cells, row: i + 1 }))
    .slice(1)
    .filter(({ cells }) => cells.some((c) => text(c) !== ""));
  if (body.length === 0) return { ok: false, errors: [{ row: 0, column: "", problem: "noRows" }] };
  if (body.length > MAX_IMPORT_ROWS)
    return {
      ok: false,
      errors: [{ row: 0, column: "", problem: "tooManyRows", value: String(body.length) }],
    };

  // 2. Every row.
  const tasks: ImportTask[] = [];
  const seen = new Map<string, number>();
  const header_ = (key: ImportColumn) => IMPORT_COLUMNS.find((c) => c.key === key)!.header;
  for (const { cells, row } of body) {
    const fail = (key: ImportColumn, problem: ImportProblem, value?: string) =>
      errors.push({ row, column: header_(key), problem, ...(value ? { value } : {}) });
    const before = errors.length;

    const title = text(at(cells, "title"));
    if (!title) fail("title", "required");
    else if (title.length > 300) fail("title", "tooLong");

    const email = text(at(cells, "email")).toLowerCase();
    const person = email ? ctx.findPerson(email) : null;
    if (!email) fail("email", "required");
    else if (!person) fail("email", "unknownPerson", email);
    else if (!ctx.canAssign(person.id)) fail("email", "notAllowed", person.name);

    const rawDue = at(cells, "due");
    const due = importDate(rawDue);
    if (text(rawDue) === "") fail("due", "required");
    else if (!due) fail("due", "badDate", text(rawDue));
    else if (due < ctx.today) fail("due", "datePast", due);
    else if (due > addDays(ctx.today, MAX_DAYS_AHEAD)) fail("due", "dateTooFar", due);

    const priority = importPriority(at(cells, "priority"));
    if (!priority) fail("priority", "badPriority", text(at(cells, "priority")));

    const details = text(at(cells, "details"));
    if (details.length > 5000) fail("details", "tooLong");

    if (errors.length > before || !person || !due || !priority) continue;
    const key = `${title.toLowerCase()}|${person.id}|${due}`;
    const first = seen.get(key);
    if (first) {
      fail("title", "duplicate", String(first));
      continue;
    }
    seen.set(key, row);
    tasks.push({
      row,
      title,
      ownerId: person.id,
      ownerName: person.name,
      dueDate: due,
      priority,
      details,
    });
  }
  return errors.length ? { ok: false, errors } : { ok: true, tasks };
}
