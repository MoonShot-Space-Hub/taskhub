/**
 * Saves CRON_SECRET (from .env.local) in Supabase Vault as 'cron_secret', so the
 * 5-minute timer (pg_cron, migration 1100) can call /api/cron/tick. Put the same
 * value in Vercel → Settings → Environment Variables → CRON_SECRET.
 *
 *   npm run set-cron-secret
 *
 * The secret is never printed; it goes to the database through a temporary file
 * that is removed straight away. Needs `npx supabase login` + `npx supabase link`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const secret = process.env.CRON_SECRET?.trim() ?? "";
if (secret.length < 32 || !/^[A-Za-z0-9_-]+$/.test(secret)) {
  console.error("Fill CRON_SECRET in .env.local first (32+ letters/digits, no spaces).");
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "taskhub-"));
const file = join(dir, "cron-secret.sql");
try {
  writeFileSync(
    file,
    `do $$
begin
  if exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '${secret}');
  else
    perform vault.create_secret('${secret}', 'cron_secret', 'MK TaskHub 5-minute timer');
  end if;
end $$;`,
    { mode: 0o600 },
  );
  execFileSync("npx", ["supabase", "db", "query", "--linked", "-f", file], {
    stdio: ["ignore", "ignore", "inherit"],
    shell: process.platform === "win32",
  });
  console.log("Saved. The timer will start calling the app within 5 minutes.");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
