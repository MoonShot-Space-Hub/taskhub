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

if (!existsSync(proxyPath)) {
  console.error(`${proxyPath} not found — nothing to hide, aborting.`);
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
