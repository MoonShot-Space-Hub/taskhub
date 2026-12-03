/**
 * npm run check:column-grants
 *
 * Enforces this project's own rule (supabase/migrations/20261030004000_private_columns.sql):
 * "A column added to [employees or tool_accounts] later must be granted to `authenticated`
 * in its own migration." Missing this exact step broke sign-in for everyone once already
 * (Version 2.36.1/2.36.2 — `home_access_level` was added in migration 5700 but only granted
 * one migration later, in 5800). This check reads every migration file (not just new ones in
 * a PR) and fails if any column ever added to these two tables has no matching
 * `grant select (...)` anywhere in the migration history, and no explicit exemption comment.
 *
 * To deliberately add a column that must stay unreadable by `authenticated` (like
 * `employees.notes` or `tool_accounts.price_amount` already are), add a line comment
 * anywhere in the same migration file: `-- no-authenticated-grant: <column name>`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = "supabase/migrations";
const WATCHED_TABLES = ["employees", "tool_accounts"] as const;

// The column-grant rule only started here (supabase/migrations/20261030004000_private_columns.sql):
// it revoked the old table-wide grant and re-granted every THEN-EXISTING column except a few named
// sensitive ones, via a dynamic `information_schema.columns` query — not a literal column list this
// script's regex can see. Columns added by migrations at or before this one were already covered by
// that retroactive re-grant (or deliberately excluded by name in that same migration), so only
// columns added by LATER migrations are this check's concern — that is the actual rule CLAUDE.md
// and that migration's own comment describe ("A column added... later must be granted...").
const RULE_STARTS_AFTER = "20261030004000";

type Added = { table: string; column: string; file: string };

function findAddedColumns(table: string, file: string, sql: string): Added[] {
  const added: Added[] = [];
  const alterRe = new RegExp(`alter\\s+table\\s+public\\.${table}\\b([\\s\\S]*?);`, "gi");
  for (const alterMatch of sql.matchAll(alterRe)) {
    const body = alterMatch[1] ?? "";
    const columnRe = /add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi;
    for (const columnMatch of body.matchAll(columnRe)) {
      added.push({ table, column: columnMatch[1]!.toLowerCase(), file });
    }
  }
  return added;
}

function findGrantedColumns(table: string, sql: string): Set<string> {
  const granted = new Set<string>();
  const grantRe = new RegExp(
    `grant\\s+select\\s*\\(([^)]*)\\)\\s*on\\s+public\\.${table}\\s+to\\s+authenticated`,
    "gi",
  );
  for (const match of sql.matchAll(grantRe)) {
    for (const col of match[1]!.split(",")) {
      granted.add(col.trim().replace(/"/g, "").toLowerCase());
    }
  }
  return granted;
}

function findExemptedColumns(sql: string): Set<string> {
  const exempted = new Set<string>();
  const re = /--\s*no-authenticated-grant:\s*(\w+)/gi;
  for (const match of sql.matchAll(re)) {
    exempted.add(match[1]!.toLowerCase());
  }
  return exempted;
}

const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const allAdded: Added[] = [];
const grantedByTable = new Map<string, Set<string>>(WATCHED_TABLES.map((t) => [t, new Set()]));
const exempted = new Set<string>();

for (const file of files) {
  const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
  const filePrefix = file.slice(0, RULE_STARTS_AFTER.length);
  for (const table of WATCHED_TABLES) {
    if (filePrefix > RULE_STARTS_AFTER) {
      allAdded.push(...findAddedColumns(table, file, sql));
    }
    for (const col of findGrantedColumns(table, sql)) grantedByTable.get(table)!.add(col);
  }
  for (const col of findExemptedColumns(sql)) exempted.add(col);
}

const missing = allAdded.filter(
  (a) => !grantedByTable.get(a.table)!.has(a.column) && !exempted.has(a.column),
);

if (missing.length > 0) {
  console.error(
    "Column(s) added to a restricted-grant table with no `authenticated` grant found anywhere, and no `-- no-authenticated-grant:` exemption comment:\n",
  );
  for (const m of missing) {
    console.error(`  public.${m.table}.${m.column}  (added in ${m.file})`);
  }
  console.error(
    "\nEither add `grant select (...) on public.<table> to authenticated` for this " +
      "column in a migration, or mark it deliberately private with a comment:\n" +
      "  -- no-authenticated-grant: <column name>",
  );
  process.exit(1);
}

console.log(
  `OK — every column ever added to ${WATCHED_TABLES.join("/")} is granted to ` +
    `authenticated or explicitly marked private (${allAdded.length} column(s) checked).`,
);
