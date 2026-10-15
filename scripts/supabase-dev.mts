/**
 * Runs Supabase CLI commands against the DEVELOPMENT project only.
 *
 *   npm run db:push:dev   apply new migrations + fake seed to the dev project
 *   npm run test:db       run the pgTAP rule tests (supabase/tests) on the dev project
 *
 * Reads SUPABASE_DB_URL (the dev project's connection string) from .env.local.
 * Refuses to touch the production project: production changes go through
 * `npx supabase link` + `npx supabase db push` only after the owner's OK.
 */
import { spawnSync } from "node:child_process";

const PRODUCTION_PROJECT_REF = "ptqxgjqjsgtdjruximqf";

const command = process.argv[2];
const dbUrl = process.env.SUPABASE_DB_URL;

if (!dbUrl) {
  console.error("Fill SUPABASE_DB_URL in .env.local with the taskhub-dev connection string.");
  process.exit(1);
}
if (dbUrl.includes(PRODUCTION_PROJECT_REF)) {
  console.error("SUPABASE_DB_URL points at the PRODUCTION project. This command is for dev only.");
  process.exit(1);
}

const args =
  command === "push"
    ? ["supabase", "db", "push", "--db-url", dbUrl, "--include-seed", "--yes"]
    : command === "test"
      ? ["supabase", "test", "db", "--db-url", dbUrl]
      : null;

if (!args) {
  console.error("Usage: node scripts/supabase-dev.mts <push|test>");
  process.exit(1);
}

const result = spawnSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
