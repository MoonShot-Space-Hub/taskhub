import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // OpenNext / Cloudflare Workers build output (generated, never hand-edited).
    ".open-next/**",
    ".wrangler/**",
    // Not this app: other people's folders that sometimes sit in this checkout
    // (see CLAUDE.md "Untracked files in the main checkout that are NOT TaskHub"),
    // and other Claude Code sessions' worktrees.
    "wp-ai-lead-generation/**",
    "leaddesk/**",
    "leaddesk-short/**",
    "mv-explainer/**",
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
