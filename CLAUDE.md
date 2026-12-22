# MV Connect (was MK TaskHub) — project brief for Claude

@AGENTS.md

> This file is the source of truth for how this app is built. It was created from the owner's
> brief of 2026-10-15. When the owner's later instructions differ, they win — update this file.
> **How this file is organised (2026-12-17):** only the rules and facts that are true _now_ live
> here. The detailed technical notes for every version (what was built, which files, why) moved,
> word for word, to [docs/version-notes.md](docs/version-notes.md); the owner's original
> 2026-10-15 brief (dashboards, AI features, Google Drive, phases…) is kept, word for word, in
> [docs/original-brief.md](docs/original-brief.md) — **historical, many parts were later changed
> or removed**. Plain-words release notes: [docs/changelog.md](docs/changelog.md). Decisions and
> reasons: [docs/decisions.md](docs/decisions.md).
>
> **After each PR:** add the version's technical note at the bottom of `docs/version-notes.md`,
> a plain-words entry at the top of `docs/changelog.md`, and change this file only if a rule or a
> "where things live" fact changed.

## Current status

- **Latest version:** 2.153 (2026-12-22) — Ads stats: chat card laid out like the campaign sheet, no 3-field limit for formula templates (`isFormulaTemplate`), formula "In the chat" show / after "Show more" / hidden helper (`hiddenInChat`), totals-vs-average rollup (`rollup`, `rolledUpFormulaValues`), "Your formulas" buttons, plain B1 wording; 2.152: stats template "Add field" ticks "Show in chat summary" only while fewer than 3 are ticked (Ads team hit "Pick at most 3"); 2.151: big YouTube / Instagram link thumbnails in chat (`src/lib/video-links.ts`), 30 files at a time, soft-theme night mode fix (Sidhartha, PR #261); 2.150: Home sun/moon light-dark switch (`ThemeToggle`); photo viewer zoom (`ImageLightbox`); chat sender names link to a DM, message arrow menu with Reply/React; 2.149: one company chat theme (Super Admin only, `app_settings.chat_theme`) + own photo for everyone; Ads campaign template (campaign name/dates/note, tap-to-add formulas) and tidy stats tables; 2.148: chat backgrounds + "Read more"; 2.147: chat themes, back arrows, Team Stats download,
  Ads campaign stats (formula columns, photos with stats, report with photos), on top of
  Sidhartha's meeting recorder (2.146, PR #254). Full history:
  [docs/version-notes.md](docs/version-notes.md).
- **Live sites:** Cloudflare Workers is the **primary** host — https://mvconnect.mymoonshot.in
  and https://connect.mymoonshot.in (Workers Paid plan, `wrangler.jsonc` `limits.cpu_ms`).
  Vercel (https://taskhub-six-eta.vercel.app) is only a backup mirror; its address redirects
  (307, temporary on purpose) to `mvconnect.mymoonshot.in` (`next.config.ts`).
- **Files:** new uploads go to Cloudflare R2 (private bucket `mv-connect-files`, binding
  `FILES`); files from before 2026-12-05 stay in Supabase Storage (`chat-files`,
  `training-sop-files`) for good. Opening looks in R2 first, then Supabase. **Every new upload
  or file link must use `src/server/storage.ts` (`prepareUpload` / `fileExists` / `fileLink` /
  `removeFiles`) and `uploadPrepared` (`src/lib/upload.ts`), never `supabase.storage`
  directly.**
- **Database:** Supabase project `taskhub` only — **no `taskhub-dev` project exists**. Every
  migration in `supabase/migrations/` up to 2026-12-17 (`…009200_chat_whatsapp_extras`) is
  applied on production (checked 2026-12-17 with `npx supabase migration list --linked`).
- **AI:** off for everyone. Assistant, AI reports, Automations and Team trackers are hidden
  (`notFound()` / flags false); code and data are kept so they can come back later.
- **WhatsApp alerts:** every notification also goes through Wati (`src/lib/wati.ts`) to people
  with `employees.phone` set; one approved template, named by the `WATI_TEMPLATE_NAME` secret.
- **Open owner items:** department trackers (owner collecting each team's choices); email
  sending service for production (not needed while sign-in is admin-set passwords).

## Where things live

- **Permissions:** `src/lib/permissions.ts` (+ per-feature `canX()` in `src/lib/<feature>.ts`),
  mirrored by Row Level Security and `can_*_for()` SQL functions.
- **Reads:** `createSessionClient()` (RLS decides). **Writes:** `src/server/*` services → zod →
  permission check → `createServiceClient(actorId)` (sends `x-actor-employee-id`, so
  history triggers know who did it).
- **Who am I:** `getCurrentEmployee()` (`src/lib/session.ts`) — resolves through
  `current_employee_id()`, so Super Admin "Switch view" sees exactly the other person's access.
  **Never wrap a per-person loader in `React.cache()`** (Cloudflare isolates can share it
  across requests — Version 2.96 identity leak).
- **Text:** all UI words in `messages/en.json` (next-intl). When a screen or button name
  changes, update the `guide.*` text too (`guide.test.ts` checks it).
- **Timer:** Supabase pg_cron `taskhub-tick` every 5 min → `public.call_app_tick()` →
  `POST https://connect.mymoonshot.in/api/cron/tick` (Bearer secret from Vault `cron_secret`).
  Daily jobs (`runDaily`, jobs.ts) are idempotent via `job_runs`; failed or stuck (15 min) runs
  are retried by the next tick.
- **Alerts:** `notify()` (`src/server/notify.ts`) → bell row + Web Push + WhatsApp.
- **Chats:** groups' rules in `groupPowers()` (permissions.ts); group changes are
  `kind = 'system'` messages with JSON bodies (`src/lib/system-event.ts`); "All HODs" =
  `conversations.system_key = 'hods'`; announcements group = "MV announcements".
- **Tools & Credentials:** `/tools`; logins in Vault `tool_account_login:<account id>`, read
  only via `tool_account_login_get()` for keepers or a live approved `tool_access`.
- **Paged reads:** Supabase returns at most 1,000 rows per request — use `fetchAll`
  (`src/lib/supabase/fetch-all.ts`) for lists that can grow. Chats load 100 messages a page.
- **Live refresh:** `LiveRefresh` reloads at most every 5 s and only screens that show the
  change (`src/lib/live-relevance.ts`).

## CORE RULE: check the latest deployment first (owner, 2026-12-18)

Two GitHub accounts push and deploy this app — **MoonShot-Space-Hub** and **Sidharthavyas**
(Sidhartha, PRs from his fork) — to the same Cloudflare Worker, and Cloudflare shows the shared
`ai@mymoonshot.in` login as the author of every deploy. So **before starting new work, before
every deploy, and whenever the owner asks about updates**:

1. See what is live: `npx wrangler deployments list` (the newest is last).
2. Find which code and person it came from: its deploy message (`<branch>@<short sha>`, step 4),
   or by matching its time against `gh pr list --state all` and `git log` (fetch a fork PR with
   `git fetch origin pull/<n>/head:pr-<n>`).
3. Tell the owner, in plain words, before going on:
   > **Last update:** <what it was> by <person / account> (PR #n, branch, commit) — deployed as
   > Cloudflare version <id> on <date, IST>.
   > **Next improvement:** <what this work adds>, built on top of that.
4. Build the next release **on top of the live build's code only** (check with
   `git merge-base --is-ancestor <live commit> HEAD`); never deploy `main` or any branch that
   lacks what is live. Deploy with `npx wrangler deploy --message <branch>@<short sha>` (one
   word — spaces break it on Windows) so the next person can see exactly what is live.
5. If a deploy already removed someone's work: `npx wrangler rollback <version> -y`, then
   rebuild on top (Versions 2.143 → 2.144: PR #241 was overwritten and restored).

## How to work in this repo

- Node 24. Read `node_modules/next/dist/docs/` before writing Next.js code (Next.js 16:
  `src/proxy.ts`, not `middleware`).
- **Before pushing: `npm run check:full`** (= lint + typecheck + format + unit tests +
  `check:column-grants` + `test:e2e`). `npm run check` alone misses e2e (Version 2.95: 3 PRs
  merged with CI red). Then confirm the real GitHub Actions "Checks" run is green.
- `npm run test:db` / `npm run db:push:dev` need a dev project that does not exist — they stop
  with a clear message; ignore them until one exists.
- On Windows, do NOT edit UTF-8 files with PowerShell `Get-Content`/`Set-Content`. Use the
  editor tools.
- Never commit `.env*`, `data/private/` or personal data. Never ask the owner to paste a key in
  chat — say which env var to fill.

### Adding a database migration

1. New file `supabase/migrations/<YYYYMMDD><NNNN>_<name>.sql`, next number after the last one.
   **Never edit an applied migration.** Never DROP columns/tables with data or DELETE business
   data.
2. A new column on `employees` or `tool_accounts` → `grant select (<col>) on … to authenticated`
   in the same migration, or a `-- no-authenticated-grant: <col>` comment if it must stay
   private (`npm run check:column-grants` enforces this).
3. A new function → `revoke execute … from public, anon`; grant `authenticated` only if RLS or
   the app needs it.
4. Try it as a rolled-back trial on production: `npx supabase db query --linked -f <file>` with
   a DO block ending in `RAISE EXCEPTION`.
5. Show the owner a summary and **wait for OK** — never run SQL on production without it. Then
   `npx supabase db push`.
6. **Push the migration before merging code that uses it**, never after (Versions 2.36.1 /
   2.36.2 broke sign-in for everyone).

### Deploying (after every merge, without being asked)

1. **Follow the CORE RULE above first:** check what is live, tell the owner the last update
   and the next one, and build on top of the live code — never deploy `main` over a newer
   unmerged build.
2. `git fetch` and build from an up-to-date `main` checkout that has `.env.local` (it is
   git-ignored; a copy without it ships a client bundle with `undefined` Supabase keys —
   Version 2.72 incident). All Cloudflare files (`wrangler.jsonc`, `open-next.config.ts`,
   `scripts/build-cloudflare.mts`) are on `main`; the old `spike-cloudflare-opennext` branch is
   not used any more.
3. `npm run build:cloudflare`, then `npx wrangler deploy --message <branch>@<short sha>`.
   **On this Windows PC** Smart App Control blocks `@ast-grep/napi`, so build in WSL Ubuntu
   (fresh clone + `.env.local`, `npm ci`, `npm run build:cloudflare`), copy `.open-next` back,
   and deploy from Windows with `OPEN_NEXT_DEPLOY=true npx wrangler deploy`.
4. Confirm it worked: the real Supabase URL appears in
   `.open-next/assets/_next/static/chunks/*.js`, and the site opens signed in.
5. Vercel deploys itself on merge (backup only).

## Decision log

Full list with reasons: [docs/decisions.md](docs/decisions.md). Key ones:

| Date       | Decision                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-17 | Before any deploy, check what is live and build on top of it — never deploy `main` over someone's newer unmerged build.                       |
| 2026-12-18 | CORE RULE: two accounts deploy — check the latest deployment first, report who/what it was, build the next one on top.                        |
| 2026-12-05 | New files go to Cloudflare R2; older files stay in Supabase for good, never copied.                                                           |
| 2026-11-28 | Cloudflare is the primary host; Vercel is a backup mirror.                                                                                    |
| 2026-11-26 | No AI features for now (Assistant, AI reports, Automations hidden; code and data kept).                                                       |
| 2026-11-25 | A migration is pushed to production before (never after) merging the code that uses it.                                                       |
| 2026-10-24 | English only (Marathi and Hindi removed).                                                                                                     |
| 2026-10-15 | "Team lead" = MEMBER with active `team_leads` rows (not a stored level). People are managed by FOUNDER/ADMIN/SYSTEM; MANAGER does not.        |
| 2026-10-15 | Membership removals use `removed_at` / `left_at`, never DELETE. Only `knowledge_chunks` and `push_subscriptions` may lose rows (server only). |
| 2026-10-15 | Owner: sign-in = email + password set by admins (replaces Google + email link).                                                               |

## What we are building

**MK TaskHub**: one installable web app (PWA, phone + desktop) for **Malkansview**'s team of ~43
people in 13 teams. A very simple task manager (tiny ClickUp) + team messaging (tiny Slack) + real
AI features throughout. Display name "MV Connect", short name "MV Connect" (owner, 2026-11-03; was "MK TaskHub").

**MOST IMPORTANT:** so simple that a 10th-standard student can use it on day one without training.
When in doubt, remove features and settings. Don't add features not listed here. If anything is
unclear or seems wrong, ask instead of guessing.

- GitHub repo: `MoonShot-Space-Hub/taskhub` (private).
- Supabase project: `taskhub` (ref `ptqxgjqjsgtdjruximqf`, Mumbai region).

## Team and access levels

The real team list lives in `data/private/team_access.csv` (owner adds it; folder is git-ignored —
**never commit personal data**). Columns: `employee_id, name, email, department, extra_departments,
access_level, reports_to, notes`. Build an admin "Import team from CSV" screen and a script
`npm run import:team` that upserts people from this file.

**Teams:** Management, Admin, Ads, AI & Automation (was "AI Automation", owner 2026-11-28 — the
`tools_team` app setting and the team's row id are unchanged, only its display name), AV Team,
Content, Pages, Sales, Social Media, Studio, Support, Trading / Sales, System (hidden). A person
has one main team and optional extra teams (e.g. Mitali: Ads + Sales).

**Access levels** (CHANGED by the owner on 2026-10-16; stored in the database, never taken from
the request or the AI). Order: **Employee → HOD → Manager → HR Admin → Admin → Super Admin**.
Stored codes did not change (renaming enum values would break saved rules):

- **SUPER_ADMIN → "Super Admin"**: everything, everyone; the only one who can make or edit a
  Super Admin. In production this is the "Malkansview" account (`ai@mymoonshot.in`).
- **FOUNDER → "Admin"** (Vishal Malkan, Meghana Malkan): everything except the Super Admin's tasks
  and profile (= Manager powers + people + settings + company dashboard).
- **MANAGER → "Manager"** (Devang Varma): all teams' work except Admins' / Super Admin's; default
  approver until HODs exist.
- **ADMIN → "HR Admin"** (Priya Kotian, Sanorita, Tejaswi Masaye): manage people and access (may
  grant Employee / HR Admin only), app settings, see all tasks, assign to employees and HODs.
- **HOD** (MEMBER with active `team_leads` rows): their team's tasks, assign within their team(s),
  approve "need more time", team dashboard.
- **MEMBER → "Employee"** (everyone else): own tasks, tasks they gave, their team(s)' board
  read-only (they can comment). Admin setting "Members can see their team's tasks" defaults ON.
- **SYSTEM** (`malkansviewsubscription@gmail.com`): hidden company system account (Drive owner,
  emergency HR-Admin powers).

**Reporting line** (approvals and escalations): employee → their HOD if set, else `reports_to`
(Devang by default); HOD / HR Admin → Manager; Manager → Admin; Admin → Super Admin; Super Admin
none.

> **Production differs from the design above** (found 2026-11-27, Version 2.62): Vishal Malkan,
> Meghana Malkan and Devang Varma are all stored as `MANAGER`, and Harsh Aade as `MEMBER`.
> Vishal and Meghana carry the title "Co-founder" (`employees.title`). Access levels are only
> changed on the owner's explicit go-ahead. Several screens are trimmed for `MANAGER`
> specifically — see the Manager entries in [docs/version-notes.md](docs/version-notes.md).

## Permission rules

One place: `src/lib/permissions.ts`, mirrored by Row Level Security.

- **See task:** FOUNDER/MANAGER/ADMIN all · LEAD own + given + their teams' tasks · MEMBER own +
  given + their teams' tasks read-only (if setting on).
- **Create/assign to:** FOUNDER anyone · MANAGER anyone except founders · ADMIN members, leads,
  admins · LEAD self + members of their teams · MEMBER self only.
- **Update status/progress/blocker/comment:** owner, plus anyone who can manage the task.
- **Change due date, priority, reassign, hold, cancel:** FOUNDER all · MANAGER all except founders'
  tasks · ADMIN tasks of members/leads · LEAD tasks in their teams · MEMBER only tasks they created
  for themselves.
- **"Need more time":** anyone on own task → goes to their approver; approver approves with one tap
  (changes due date) or declines with a note.
- **"Ask another team":** anyone → notifies that team's lead (or the manager) with a one-tap
  "Create task from this request".
- **Messaging:** anyone can message anyone and create team groups; only ADMIN/MANAGER/FOUNDER (and the
  AI & Automation team, Version 2.88) post in "MV announcements".
- **Nobody can delete anything.**

## Sign-in (CHANGED by the owner on 2026-10-15)

- **Email + password, given by an admin.** Admins set (or "Make a password") a person's password
  in Admin → People when adding/editing them and hand it over. Forgot password → ask the admin to
  set a new one. No Google button, no email links (Google/magic-link code paths were removed from
  the UI; `/auth/callback` stays for a possible later return).
- First admin / emergencies: `npm run set-password` (reads the secret key via the Supabase CLI,
  password typed hidden).
- Only emails present in `employees` (active = true) can get in; the account is linked to the
  employee on first sign-in (`link_me_to_employee()`). Anyone else sees "not on the team list".
- Sign-in itself needs only the public key; adding people / setting passwords needs
  `SUPABASE_SECRET_KEY` on the host (Cloudflare secret; Vercel env var for the backup). `/api/health` says whether it works (never shows keys).

## Golden rules (never break)

1. Only five big bottom buttons (owner changed 2026-10-17, was four): **Home · Tasks · Messages ·
   Notes · Me**. Notes holds My Notes, the recorder and Reminders (routine). (Exception by the
   owner, Version 2.45: the Manager's phone bar has only Home · Messages · Me.)
2. Creating a task = 3 fields: **What · Who · By when** — all required (owner, 2026-11-23: What
   is required again; the card title is the work and the person's name is at the bottom; the
   2026-11-13 "Task for <name> – <date>" auto title was removed) (chips Today / Tomorrow / In a
   week + date picker). Priority optional, default Medium.
3. Nothing is ever deleted: no delete buttons, endpoints or SQL for tasks, people, messages,
   comments, history, files, notifications. Tasks "Cancelled", people "switched off", files
   "archived". Enforce with database triggers. **Only exception (owner, 2026-10-21):** the
   Super Admin may "Delete forever" archived tools / tool accounts, archived projects / project
   tasks and archived notes (with their files) — only through the `purge_*` database
   functions (service role, after `canPurge`). **Chat (owner, 2026-10-22, like WhatsApp):**
   anyone may "Delete for everyone" only their own messages (`delete_my_message`, leaves
   "This message was deleted"; since 2.14 the original is kept in `message_deletions`, Super Admin only); "Delete for me" hides any message for that person.
4. Permissions enforced on the server (`src/lib/permissions.ts`) AND by Supabase RLS. Never trust
   the client or the AI.
5. Every task change lands in an append-only `task_history` (who, when, old → new), written by a
   database trigger using actor headers sent by the server; manual dashboard edits recorded as
   "Manual".
6. All UI text in English (next-intl, `messages/en.json`). **Owner, 2026-10-24:** Marathi and
   Hindi removed; English only.
7. India time (Asia/Kolkata) for business dates and schedules.
8. No secrets in code, git, logs or chat. Keys only in `.env.local` (git-ignored), Cloudflare Worker
   secrets (`wrangler secret put`) and Vercel env vars. Provide `.env.example`. Never ask the owner to paste a key into chat — say which env var
   to fill.
9. Plain words ("Mark done", "I'm blocked", "Need more time"). No jargon.
10. Accessible: 44px targets, labels, visible focus, colour never the only signal.
11. AI never acts silently on important things: AI-suggested tasks are suggestions the person
    confirms. Every AI call is logged.

## Database rules

- Supabase project `taskhub` (ref `ptqxgjqjsgtdjruximqf`, Mumbai region). Migrations: see
  "Adding a database migration" above.
- RLS ON for every table. Signed-in users may only SELECT what the rules allow; all writes go
  through the server (service role with actor headers).
- `forbid_delete` / `append_only` triggers enforce golden rule 3; `task_history` is written by
  trigger. `notifications`: only `read_at` may change. `push_subscriptions` is the only table
  where rows may be removed (expired devices).
- `supabase/seed.sql`: FAKE sample data only (never the real team in seed or tests).

## Design

- Theme colours are tokens in `src/app/globals.css` — read them there; don't hard-code colours.
  Since 2026-12-12 the main accent is the ClickUp violet `--ink` `#6647F0`, with `#0091FF` for the
  chat send/read accent. Status colours stay: haldi `#B45309` (due today), red `#DC2626`
  (overdue/blocked), green `#047857` (done). Light is the default theme; dark mode supported.
- Each page has its own colour and clay icon (`PageHeader`, `PAGE_COLORS` in
  `src/lib/page-theme.ts`, no colour repeated). Colour mixes were picked to pass WCAG AA in light
  and dark — recheck contrast before changing `--tint-*`.
- Cards use the `glass` utility (`globals.css`); tables, inputs and chat bubbles stay solid.
- Task status: a plain, flat **status tag** (`src/components/stamp.tsx`); the word is always
  shown, so colour is never the only signal.
- System font stack ending with "Noto Sans Devanagari", "Nirmala UI". App icon: the Malkansview
  logo mark.

## GitHub workflow

- One branch per change (e.g. `v2.144-news-plus-chat`), small commits, push, open a pull
  request with a summary; the owner merges after review. **Never force-push main.**
- `data/private/`, `.env*` and any personal data are git-ignored.
- Keep README (setup for a non-expert), `docs/version-notes.md`, `docs/changelog.md` and (only
  when a rule changes) this file updated in each PR.
