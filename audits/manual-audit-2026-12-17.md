---
audit_kind: manual
run_date: "2026-12-17"
git_head: "4b1d90b"
branch: "main"
dirty_tree: true
previous_reports: []
scores:
  {
    paths: 21,
    rules: 12,
    findability: 19,
    structure: 13,
    total: 65,
    cap: "75 (stale deploy steps) — not binding",
  }
---

# Manual audit — taskhub (MV Connect), 2026-12-17

## 1. Conclusion

**What works:** almost every file path, npm script, env var and migration number named in
CLAUDE.md is real (117 of 126 paths resolve; the 9 that don't are mostly route patterns or
intentionally deleted files). Version entries name their exact files, so "where does feature X
live" is answered directly. Hard-won lessons (column grants, push migration before merge,
`check:full`, `.env.local` on Cloudflare builds) are written down and two are enforced by scripts.

**Most consequential problem:** the manual still contains **old instructions that later entries
overrode but never removed**. A fresh session reading top-to-bottom will meet a deploy rule that
says the Cloudflare files are "only on `spike-cloudflare-opennext`, never on `main`" (they are on
`main` since Version 2.73), a dev-database workflow for a `taskhub-dev` project that doesn't
exist, Google/magic-link sign-in, Vercel Cron, Marathi/Hindi, and "Ask assistant" on Home. The
file is ~2,600 lines / ~36k tokens, 139 version entries, and the "Current phase" line still says
Version 1.2.

**Scope:** root `CLAUDE.md`, `AGENTS.md`, `docs/decisions.md`, `docs/changelog.md`, `package.json`,
`.env.example`, `supabase/migrations/` file names, sampled `src/` files. No production database,
Cloudflare or Vercel checks (read-only, by design). Working tree was dirty (uncommitted UI work);
findings are about committed manual text at `4b1d90b`.

Findings: **7 confirmed defects**, **2 verification gaps**, **3 improvement opportunities**.

## 2. CLAUDE.md / AGENTS.md findings

Manuals: `CLAUDE.md` **checked** · `AGENTS.md` **checked** (9 lines, only the Next.js "read the docs
in node_modules" note; imported by CLAUDE.md via `@AGENTS.md` — agrees, no conflict) · no scoped
manuals found below root.

| File:line                                                                                                                                       | Rule or claim                                                                                                                                                                     | Finding and effect                                                                                                                                                                                                                                                                                                                                     | Recommended change                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [CLAUDE.md:2222-2234](../CLAUDE.md:2222)                                                                                                        | "Deploying to Cloudflare from a throwaway `git worktree` (the usual way, since the Cloudflare-only files … live only on the `spike-cloudflare-opennext` branch, never on `main`)" | **Conflicting / stale (MAN-20261217-01).** Version 2.73 ([CLAUDE.md:794](../CLAUDE.md:794)) moved them to `main`; `wrangler.jsonc`, `open-next.config.ts`, `scripts/build-cloudflare.mts` and `npm run deploy:cloudflare` all exist on `main`. A new session may deploy from the stale spike branch — the exact path behind the Version 2.72 incident. | Replace the paragraph with: "Deploy: after merge, from the main checkout run `npm run deploy:cloudflare` (`.env.local` must be present)."                                            |
| [CLAUDE.md:12](../CLAUDE.md:12)                                                                                                                 | "Current phase: Version 1.2 task views on branch `v1.2-task-views`"                                                                                                               | **Stale (MAN-20261217-02).** Latest is Version 2.138. First thing a session reads about status is wrong.                                                                                                                                                                                                                                               | Make "Current status" 5–10 lines: latest version, primary site, open items.                                                                                                          |
| [CLAUDE.md:2482](../CLAUDE.md:2482), [2241](../CLAUDE.md:2241)                                                                                  | Workflow: develop on `taskhub-dev`, `npm run db:push:dev`, `test:db`                                                                                                              | **Conflicting (MAN-20261217-03).** [CLAUDE.md:1694](../CLAUDE.md:1694) says no `taskhub-dev` exists; DB checks are rolled-back trials on production.                                                                                                                                                                                                   | Rewrite the Database "Workflow" bullet to the rolled-back-trial process + owner approval.                                                                                            |
| [CLAUDE.md:2490](../CLAUDE.md:2490), [2505](../CLAUDE.md:2505), [2558](../CLAUDE.md:2558), [2574](../CLAUDE.md:2574), [2366](../CLAUDE.md:2366) | Tech stack "Auth with Google + magic link", "Vercel Pro"; "Scheduled jobs (Vercel Cron)"; phases with Marathi/Hindi; Home "Ask assistant"                                         | **Stale (MAN-20261217-04).** Overridden by Sign-in section (password), pg_cron `taskhub-tick` (Timer bullet), golden rule 6 (English only), Versions 2.52/2.54/2.108 (AI removed).                                                                                                                                                                     | Move the original brief sections (Tech stack, Dashboards, AI features, Phases, Scheduled jobs) to `docs/original-brief.md` with a "historical" header; keep a short current version. |
| [CLAUDE.md:2279](../CLAUDE.md:2279), [1693](../CLAUDE.md:1693)                                                                                  | "SUPER_ADMIN … (Harsh Aade only)", "Super Admin = Harsh"                                                                                                                          | **Conflicting (MAN-20261217-05).** Version 2.62 ([CLAUDE.md:613](../CLAUDE.md:613)) found production has Vishal/Meghana/Devang as `MANAGER`, Harsh as `MEMBER`, real Super Admin = "Malkansview" account. Role-based work may target the wrong person.                                                                                                 | Update the Access levels list to production reality (or say "design vs production differ, see 2.62").                                                                                |
| [CLAUDE.md:2520](../CLAUDE.md:2520) vs [88](../CLAUDE.md:88)                                                                                    | Design colours `#213880` / `#066DBE` vs Version 2.5 `#24408A` / `#0277C5`                                                                                                         | **Conflicting (MAN-20261217-06).** Two "official" brand colours.                                                                                                                                                                                                                                                                                       | Check `globals.css` tokens, keep one pair in Design.                                                                                                                                 |
| [CLAUDE.md:1519](../CLAUDE.md:1519), [1606](../CLAUDE.md:1606), [2110](../CLAUDE.md:2110)                                                       | Migrations 7600, 7800, 9000 "not yet pushed"                                                                                                                                      | **Unverified (MAN-20261217-07).** Later migrations (7900+, 9100) and merged PR #238 suggest they were pushed, but the text was never settled. A session may try to push them again.                                                                                                                                                                    | Owner/session with DB access confirms, then mark "pushed YYYY-MM-DD".                                                                                                                |
| [CLAUDE.md:2419](../CLAUDE.md:2419)                                                                                                             | AI provider layer `src/lib/ai/providers/anthropic.ts` / `openai.ts`                                                                                                               | **Broken (MAN-20261217-08).** `src/lib/ai/` doesn't exist (AI lives in `src/server/ai*.ts`).                                                                                                                                                                                                                                                           | Fold into the historical-brief move above.                                                                                                                                           |
| [CLAUDE.md:1611](../CLAUDE.md:1611), [40-45](../CLAUDE.md:40), [76-79](../CLAUDE.md:76), [1659](../CLAUDE.md:1659)                              | Version ordering/labels                                                                                                                                                           | **Findability (MAN-20261217-09).** 2.90/2.91 sit after 2.116; 1.7 before 1.6; two entries labelled "2.3.2"; "Version 2.41 above" referenced but no 2.41 entry; 2.120–2.125 unnumbered (MV Stats parts).                                                                                                                                                | Done as part of moving history to the changelog.                                                                                                                                     |

Downstream files (not manual defects, but the manual routes to them):

- **[docs/changelog.md](../docs/changelog.md)** stops at Version 2.131 (manual is at 2.138) — MAN-20261217-10.
- **[docs/decisions.md](../docs/decisions.md)** newest row is 2026-11-25; three weeks of decisions (Cloudflare primary, Wati, MV Stats, etc.) only exist in CLAUDE.md prose — MAN-20261217-11.

What the manuals already do well: every version entry names exact files/functions and the
owner's own words, so intent is never guessed; incident lessons are explicit.

**No manuals were changed.**

## 3. Paths check

126 unique backticked paths under `src/ scripts/ docs/ public/ messages/ supabase/ e2e/` checked
with `ls`: **117 found, 9 not found.** Of the 9: 3 are app-route patterns written without
`src/app/(app)/` (`messages/[id]/page.tsx` etc. — fine in context), 2 globs (`src/server/*`,
`supabase/migrations/*.sql`), 1 command (`node scripts/build-cloudflare.mts`), 1 runtime artefact
(`src/proxy.ts.cloudflare-disabled`), 1 intentionally deleted (`glass-cursor.tsx`, Version 2.78
says so), **1 truly broken** (`src/lib/ai/providers/anthropic.ts`).
All 11 npm scripts named in "How to work" exist in `package.json`. `WATI_*` env vars present in
`.env.example`. Latest migrations 9000/9100 exist on disk.

## 4. Routing probes

| #   | Question                                                    | Route                                                                                                                                                       | Result                                                                                                                                                                   |
| --- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Deploy a merged change; which site is primary?              | "Deploy after every merge" ([538](../CLAUDE.md:538)) → "see Version 2.38 for the steps" → 2.73 → "How to work"                                              | **Found with digging + conflict.** Primary = Cloudflare is clear; steps are spread over 4 places and one is wrong (MAN-01). Real command is `npm run deploy:cloudflare`. |
| 2   | Where are permission rules; DB mirror?                      | Golden rule 4 / "Permission rules" → `src/lib/permissions.ts` + RLS                                                                                         | **Direct.** File exists; `revoke … from public, anon` pattern visible in migration 9000.                                                                                 |
| 3   | Add a migration safely                                      | Scattered: 2.3.1 (grants), 2.3.2 (revoke), 2.36.1 (push before merge), [1694](../CLAUDE.md:1694) (rolled-back trial), Database section (never edit applied) | **Found with digging + conflict** (dev project, MAN-03). No single checklist.                                                                                            |
| 4   | Where does the newest feature live? (2.138 stats report)    | Version 2.138 entry → `effectiveLeadFields()` in `src/lib/stats.ts`, `StatsReportView`                                                                      | **Direct.** Both found (`src/lib/stats.ts:294`, `src/components/stats/stats-report.tsx`).                                                                                |
| 5   | Why was a past decision made? (migration-before-merge rule) | Decision log link → `docs/decisions.md` 2026-11-25 row                                                                                                      | **Direct** for this one; but the log is 3 weeks behind (MAN-11), so newer decisions need a CLAUDE.md search.                                                             |

## 5. What works

1. Paths, scripts and migration numbers are accurate (~99% of sampled paths resolve).
2. Two of the most dangerous rules are enforced by tools: `check:column-grants` and `check:full`.
3. Incident write-ups (2.36.x, 2.72, 2.95, 2.96) explain cause, fix and the rule going forward.

## 6. Score (verified manual reliability)

| Area        | Criteria                                                                                                       | Subtotal |
| ----------- | -------------------------------------------------------------------------------------------------------------- | -------- |
| Paths       | P1 5 · P2 3 (small sample) · P3 5 · P4 3 (unsettled "not yet pushed") · P5 5                                   | **21**   |
| Rules       | R1 3 (all present, scattered) · R2 0 (>2 contradictions) · R3 3 · R4 3 (stale alternative steps remain) · R5 3 | **12**   |
| Findability | F1 3 · F2 5 · F3 3 · F4 5 · F5 3                                                                               | **19**   |
| Structure   | S1 1 (current phase wrong) · S2 3 · S3 3 · S4 3 (~36k tokens) · S5 3                                           | **13**   |

Raw **65/100**. Cap 75 (deploy steps stale) applies but doesn't bind. **Final 65.**
Limits: unverified items (MAN-07) earned no points but are not counted as broken.

## 7. Top improvements

1. **Repair — deploy section (MAN-01).** Replace [CLAUDE.md:2222-2234](../CLAUDE.md:2222) with the
   one-line `npm run deploy:cloudflare` rule from the main checkout. _Done when_ a search for
   `spike-cloudflare-opennext` only finds historical version entries.
2. **Repair — split history from rules (MAN-02, 04, 08, 09, 10).** Keep CLAUDE.md to: current
   status (short), golden rules, how to work (deploy, migrations checklist, checks), permissions,
   design. Move all Version entries into `docs/changelog.md` (bringing it to 2.138) and the
   original brief sections into `docs/original-brief.md`. _Done when_ CLAUDE.md < 15k tokens and
   the five probes above are answered directly.
3. **Verify — migrations 7600/7800/9000 (MAN-07)**, then write a single "Adding a migration"
   checklist (number, never edit applied, grants, revoke from anon, rolled-back trial, owner OK,
   push before merge). _Done when_ no "not yet pushed" remains unsettled.

## 8. Progress since last audit

First recorded baseline — no earlier `audit_kind: manual` report in `audits/`.

## 9. Finding ledger

| ID              | Class                    | Location                           | First seen | Status | Evidence                | Done when                     |
| --------------- | ------------------------ | ---------------------------------- | ---------- | ------ | ----------------------- | ----------------------------- |
| MAN-20261217-01 | Defect                   | CLAUDE.md:2222                     | 2026-12-17 | New    | Files on main; 2.73     | Paragraph replaced            |
| MAN-20261217-02 | Defect                   | CLAUDE.md:12                       | 2026-12-17 | New    | Latest is 2.138         | Status section current        |
| MAN-20261217-03 | Defect                   | CLAUDE.md:2482, 2241               | 2026-12-17 | New    | vs line 1694            | Workflow rewritten            |
| MAN-20261217-04 | Defect                   | CLAUDE.md:2490/2505/2558/2574/2366 | 2026-12-17 | New    | Later versions override | Brief marked historical       |
| MAN-20261217-05 | Defect                   | CLAUDE.md:2279, 1693               | 2026-12-17 | New    | 2.62 production finding | Access list matches prod      |
| MAN-20261217-06 | Defect                   | CLAUDE.md:2520 vs 88               | 2026-12-17 | New    | Two colour pairs        | One pair                      |
| MAN-20261217-07 | Verification gap         | CLAUDE.md:1519/1606/2110           | 2026-12-17 | New    | Later migrations exist  | Each marked pushed/not        |
| MAN-20261217-08 | Defect                   | CLAUDE.md:2419                     | 2026-12-17 | New    | `src/lib/ai` absent     | Removed/moved                 |
| MAN-20261217-09 | Opportunity              | Version ordering                   | 2026-12-17 | New    | 2.90 after 2.116 etc.   | History in changelog, ordered |
| MAN-20261217-10 | Opportunity (downstream) | docs/changelog.md                  | 2026-12-17 | New    | Stops at 2.131          | At latest version             |
| MAN-20261217-11 | Opportunity (downstream) | docs/decisions.md                  | 2026-12-17 | New    | Newest 2026-11-25       | Recent decisions added        |
