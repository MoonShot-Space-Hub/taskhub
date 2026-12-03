/**
 * npm run build:cloudflare
 *
 * Builds the app for Cloudflare Workers via OpenNext. src/proxy.ts uses Next.js's
 * "Node.js middleware" (default since the middleware -> proxy rename), which the
 * OpenNext Cloudflare adapter does not support yet (confirmed: it throws at request
 * time — "Cannot read properties of undefined (reading 'parse')" — even though the
 * build itself succeeds). Every protected page's layout already calls
 * getCurrentEmployee(), which redirects signed-out visitors on its own, so the app
 * works correctly without the middleware — this script just hides proxy.ts for the
 * Cloudflare build only. Vercel's plain `npm run build` is untouched.
 */
import { existsSync, renameSync } from "node:fs";
import { execFileSync } from "node:child_process";

const proxyPath = "src/proxy.ts";
const hiddenPath = "src/proxy.ts.cloudflare-disabled";

function run(command: string, args: string[]) {
  execFileSync(command, args, { stdio: "inherit", shell: true });
}

if (existsSync(hiddenPath)) {
  // A previous run of this script was killed before its `finally` could rename the
  // file back (e.g. a hard-cancelled build). Nothing after this point can tell a
  // genuinely-missing proxy.ts apart from this half-renamed state, so fail loudly
  // now instead of silently building with it hidden or clobbering it on restore.
  console.error(
    `${hiddenPath} already exists — a previous build:cloudflare run did not finish ` +
      `cleanly. Rename it back to ${proxyPath} (after checking neither file was ` +
      `edited independently) before running this again.`,
  );
  process.exit(1);
}

if (!existsSync(proxyPath)) {
  console.error(`${proxyPath} not found — nothing to hide, aborting.`);
  process.exit(1);
}

// Without this, a Cloudflare build silently bakes `undefined` into the client bundle's
// Supabase URL/key — every server-rendered page still looks healthy, and only a real
// signed-in visit crashes client-side (the Version 2.72 incident). Fail at build time
// instead of discovering it from a user's crash report.
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error(
    "NEXT_PUBLIC_SUPABASE_URL is not set — the client bundle would silently build with " +
      "no Supabase URL. Make sure .env.local is present in this checkout before building.",
  );
  process.exit(1);
}

// A fresh id for every Cloudflare build, so open phones get "New version – tap to
// update" after a deploy (next.config.ts reads it; child processes inherit it).
process.env.CF_BUILD_ID ??= `cf-${Date.now().toString(36)}`;

renameSync(proxyPath, hiddenPath);
try {
  run("npx", ["next", "build"]);
  run("npx", ["opennextjs-cloudflare", "build"]);
} finally {
  renameSync(hiddenPath, proxyPath);
}
