/**
 * npm run import:team [-- path/to/file.csv] [-- --yes]
 *
 * Adds or updates people from the team CSV (default: data/private/team_access.csv)
 * in the Supabase project named in .env.local. Shows a preview first and asks for
 * "yes" before writing. Never removes or switches anyone off.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL in .env.local; the secret key comes from .env.local or
 * the linked Supabase project (see scripts/lib/secret-key.mts).
 */
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";
import { applyImport, loadImportContext } from "../src/lib/team-import/apply.ts";
import { planImport, summarise } from "../src/lib/team-import/plan.ts";
import { secretKey } from "./lib/secret-key.mts";

const args = process.argv.slice(2);
const skipQuestion = args.includes("--yes");
const file = args.find((a) => !a.startsWith("--")) ?? "data/private/team_access.csv";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url) {
  console.error("Fill NEXT_PUBLIC_SUPABASE_URL in .env.local first.");
  process.exit(1);
}

let csv: string;
try {
  csv = await readFile(file, "utf8");
} catch {
  console.error(`Could not read ${file}. Put the team list there (it is git-ignored).`);
  process.exit(1);
}

const db = createClient(url, secretKey(), { auth: { persistSession: false } });
const context = await loadImportContext(db);
const plan = planImport(csv, context);
const counts = summarise(plan);

console.log(`\nProject: ${new URL(url).host}`);
console.log(`File:    ${file}\n`);
for (const p of plan.people.filter((x) => x.action !== "unchanged")) {
  const what = p.action === "add" ? "ADD   " : `UPDATE (${p.changes.join(", ")})`;
  console.log(
    `  line ${p.line}: ${what} ${p.name} <${p.email}> ${p.accessLevel}${p.makeLead ? " + lead" : ""}`,
  );
}
for (const w of plan.warnings) console.log(`  line ${w.line}: warning: ${w.message}`);
for (const e of plan.errors) console.log(`  line ${e.line}: ERROR: ${e.message}`);
console.log(
  `\n${counts.add} to add, ${counts.update} to update, ${counts.unchanged} unchanged, ` +
    `${counts.errors} errors, ${counts.warnings} warnings.`,
);

if (counts.errors > 0) {
  console.error("\nNothing was imported. Fix the errors above and run again.");
  process.exit(1);
}
if (counts.add + counts.update === 0) {
  console.log("Everyone is already up to date.");
  process.exit(0);
}

if (!skipQuestion) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('\nType "yes" to import: ');
  rl.close();
  if (answer.trim().toLowerCase() !== "yes") {
    console.log("Cancelled. Nothing was imported.");
    process.exit(0);
  }
}

const result = await applyImport(db, plan, context.existing);
console.log(`\nDone: ${result.added} added, ${result.updated} updated.`);
for (const f of result.failed) console.error(`  line ${f.line}: FAILED: ${f.message}`);
process.exit(result.failed.length > 0 ? 1 : 0);
