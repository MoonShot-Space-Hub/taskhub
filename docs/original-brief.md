# Original brief (historical)

The owner's first brief for the app (2026-10-15), moved word for word from CLAUDE.md on
2026-12-17. **Historical — many parts were later changed or removed** (sign-in is admin-set
passwords, English only, no AI features, files in R2/Supabase not Google Drive, pg_cron not
Vercel Cron, Cloudflare not Vercel, no `taskhub-dev` project). The rules that are true now are
in [CLAUDE.md](../CLAUDE.md); what changed when is in [version-notes.md](version-notes.md).

## Dashboards (Home changes by access level)

**Everyone (top of Home):** greeting, tiles Due today / Overdue / Done this week, buttons Add task ·
Ask assistant · Message my lead, "My work today", AI daily briefing card.

- **MEMBER:** + "My team" snapshot (open / overdue for their team) and recent messages.
- **TEAM LEAD:** + team progress per person (bar, open, overdue), "Needs attention" (overdue +
  blocked), approvals waiting (more-time requests, requests from other teams), Assign a task.
- **ADMIN:** + People & access panel (never signed in, not active for 3+ days, people with no tasks,
  overloaded people with 10+ open tasks), all-teams overview, quick actions (add person, set team
  lead, import CSV), AI usage summary.
- **MANAGER:** + all 13 teams in rows (open, overdue, blocked, done this week, on-time %), company
  "Needs attention", approvals queue, AI early warnings (tasks likely to slip and why), workload by
  person.
- **FOUNDER:** + company KPIs this week vs last week (done, on-time %, overdue trend), team rows
  with drill-down, top risks, AI weekly insights, AI usage and cost.

All numbers come from SQL; tapping any tile opens the filtered task list.

## Screens

- **Tasks:** Mine / My team / All (by access), chips Open · Overdue · Blocked · Finished, team
  filter, grouped list (Overdue, Due today, Blocked/on hold, Next 7 days, Later, Finished),
  status tag, bottom sheet with allowed actions, comments, files, history; floating +.
- **Messages:** pinned Task Assistant (AI), DMs, automatic team groups (main + extra teams),
  announcements, custom groups; real time; unread counts; photo/PDF attachments; "📌 Make task" on
  any message; "Translate" and "Catch me up".
- **Me:** profile, team(s), lead, language, Auto/Light/Dark, notifications, install help, people
  directory by team with message buttons, sign out, Admin (if allowed).
- **Admin:** People (add, edit, switch off/on, set access level, set team lead, teams), Import CSV,
  Teams, AI settings, Storage (connect Google Drive), Usage.

## AI features (ALL on by default; admin can switch each on/off and choose provider)

1. Task Assistant chat (text + voice) in English/Marathi/Hindi/Hinglish, acting only through
   permission-checked tools: `list_tasks, get_task, update_task, create_task, reassign_task,
ask_more_time, ask_another_team, find_person, send_message, team_summary, schedule_followup,
get_report, search_knowledge`. **No delete tool.**
2. Smart task creation: "Sneha reel script Friday high" → filled 3-field form to confirm.
3. Voice notes → text → tasks/updates.
4. Photo → tasks (handwritten notes, whiteboard, shoot lists) → suggestions to confirm.
5. PDF help: summary, key dates, suggested tasks, Q&A on the file.
6. Translate any message to the reader's language.
7. "Catch me up": summary of a chat since last read.
8. Daily briefing (members: my day; leads/manager/founders: team or company).
9. Early warning: tasks likely to be late (low progress near due date, no updates) with the reason.
10. Meeting notes or recording → tasks with owners and dates (suggestions).
11. Weekly insights for founders and manager.
12. Ask our documents: Q&A over company documents stored in Drive, with sources, filtered by who
    may see each document.

Rules: numbers always from SQL; AI answers name the task/document used; per-user rate limits; an
"AI" label on everything AI wrote.

### AI provider layer (Claude + ChatGPT)

- `src/lib/ai/providers/anthropic.ts` (`@anthropic-ai/sdk`) and `openai.ts` (official `openai` SDK)
  behind one interface: chat with tool use, vision, transcription, embeddings.
- Table `ai_settings(feature, enabled, provider, model)` chooses per feature; env vars give
  defaults. Defaults: assistant and text reasoning → Claude (`ANTHROPIC_MODEL`, cheaper model for
  cheap tasks); transcription, embeddings (`text-embedding-3-small`, 1536 dims) and photo reading →
  OpenAI (`OPENAI_MODEL` from env). Switch providers without redeploying.
  - Decided (updated 2026-10-30): `ANTHROPIC_MODEL=claude-sonnet-5-5`, cheap tasks
    `claude-haiku-5-5` — the brief's models (they are real, current models; the earlier note
    saying otherwise was wrong). Env vars override without a deploy.
- `ai_runs` logs every call (feature, user, provider, model, tokens, duration, status, tools) —
  append-only; usage page with monthly totals per feature and person.
- `ai_suggestions(kind, created_by, source, proposed tasks JSON, status pending/accepted/dismissed)`
  for confirmation.
- Long AI routes: `export const maxDuration = 300` (Vercel Pro).

## Files: Google Drive storage

- Files are stored in the Google Drive of the system account (`malkansviewsubscription@gmail.com`):
  an admin clicks "Connect Google Drive" once in Admin → Storage (Google OAuth, scope `drive.file`);
  the refresh token is stored encrypted (Supabase Vault or AES with an env key). Folder structure:
  `MK TaskHub / <Team> / Tasks | Chats | Documents / <id>`. If we later move to Google Workspace,
  support a Shared Drive with a service account via a setting.
- Fallback: private Supabase Storage bucket when Drive isn't connected (setting).
- Table `files(provider, drive_file_id, drive_folder_id, storage_path, name, mime, size,
uploaded_by, team, visibility, task_id, conversation_id, archived_at, ai_summary, ai_extracted,
ai_processed_at)`.
- People never get direct Drive links: the app checks permissions, then streams/previews the file.
  Images and PDFs up to 15 MB; thumbnails; archive instead of delete. Show storage used vs the
  account's quota on the admin Storage page (free Gmail = 15 GB shared with Gmail/Photos).
- Write `docs/google-setup.md` step by step for a non-expert (Google Cloud project, OAuth consent
  screen, Google sign-in for Supabase, Drive API).

## Database (Supabase project "taskhub")

- Everything in `supabase/migrations/*.sql` — proper, commented SQL. **Never edit an applied
  migration; add new ones. Never DROP tables/columns with data or DELETE business data.**
- Tables: `teams`, `employees` (email unique, auth_user_id, access_level, main team, reports_to,
  active, language, last_seen_at, is_hidden), `employee_teams` (extra teams), `team_leads`, `tasks`
  (human code T-00042, owner, created_by, team, due_date, priority, status Not started/In
  progress/Blocked/On hold/Done/Cancelled, progress, blocker, source
  app/assistant/message/photo/pdf/voice/meeting, AI risk fields), `task_history` (append-only,
  trigger-written), `task_comments` (append-only), `task_files`, `approvals` (more-time and
  cross-team requests), `files`, `conversations` (dm/group/team/announcement/assistant, unique DM
  key), `conversation_members` (last_read_at, left_at), `messages` (append-only),
  `message_translations`, `notifications` (only read_at can change), `push_subscriptions` (only
  table where rows may be removed — expired devices), `followups`, `reports` (briefings, weekly
  reports, insights), `job_runs` (unique per job per day), `ai_settings`, `ai_runs`,
  `ai_suggestions`, `app_settings`, `documents`, `knowledge_chunks` (pgvector, HNSW).
- Functions/triggers: `current_employee_id()` from `auth.uid()`, access helpers (`can_see_task`,
  `can_assign_to`, `can_manage_task`, `can_see_file`, chunk visibility) with explicit-employee
  versions for server use, `forbid_delete` + no truncate on business tables, `append_only`,
  `touch_updated_at`, auto-sync team groups and announcement membership from
  employees/employee_teams, `rag_search_for(employee, embedding, count, types)`.
- RLS ON for every table. Signed-in users may only SELECT what the rules allow; all writes go
  through the server (service role with actor headers). Add `messages` and `notifications` to the
  `supabase_realtime` publication.
- `reporting` schema with read-only views for Power BI + instructions for a read-only DB user.
- `supabase/seed.sql`: FAKE sample data for local development only (never the real team in seed or
  tests).
- Tests proving: a member can't read another team's tasks when the setting is off and can when on
  (read-only); members can't assign to others; leads only within their teams; admins can't grant
  FOUNDER; DELETE rejected; history written automatically; notifications allow only read_at
  changes; non-members can't read a chat.
- Workflow (changed by owner 2026-10-15): develop on a second Supabase project `taskhub-dev`
  (`npm run db:push:dev`, `npm run test:db`) instead of local Docker. When migrations are ready and tested,
  show the owner a summary and **WAIT for OK**; then `npx supabase link --project-ref <ref>` and
  `npx supabase db push`. **Never run SQL on production without the owner's approval.**

## Tech stack

Next.js (latest stable, App Router) + TypeScript strict · Tailwind + shadcn/ui · Supabase
(Postgres, Auth with Google + magic link, Realtime, Storage; Mumbai region) · next-intl · web-push ·
zod · googleapis · @anthropic-ai/sdk · openai · Vitest + Playwright · Vercel Pro.
**Pin exact versions; ask before adding other dependencies.**

Data flow: reads via the user-session Supabase client (RLS). Writes via server actions/services:
zod → permissions.ts → service-role client with actor headers → notifications. AI tools call the
same services.

## Notifications

In-app bell + Web Push (service worker, VAPID) to phone and desktop + app-icon badge. Events: new
task, due date changed, comment, task Done/Blocked → whoever gave it, approvals
(requested/approved/declined), request from another team, new DM, added to a group, AI suggestions
ready, morning list, evening check-in, escalation, Monday report, follow-ups, daily briefing.

## Scheduled jobs (Vercel Cron, UTC, `CRON_SECRET`, idempotent via `job_runs`)

| Job                                                        | IST           | Cron (UTC)      |
| ---------------------------------------------------------- | ------------- | --------------- |
| Morning list + daily briefing                              | 09:30 Mon–Sat | `0 4 * * 1-6`   |
| Evening check-in                                           | 18:00 Mon–Sat | `30 12 * * 1-6` |
| Escalation to approver after 2 working days without update | 20:30 Mon–Sat | `0 15 * * 1-6`  |
| Early-warning check                                        | 11:30 Mon–Sat | `0 6 * * 1-6`   |
| Monday report to leads/manager                             | 09:45 Mon     | `15 4 * * 1`    |
| Monday report to founders (15 min later)                   | 10:00 Mon     | `30 4 * * 1`    |
| Follow-ups                                                 | every 15 min  | `*/15 * * * *`  |
| Knowledge indexer                                          | every 30 min  | `*/30 * * * *`  |

## Design

- Colours (owner, 2026-11-13: the two logo colours everywhere): ink/main `#213880`, focus and chat
  accent `#066DBE` (dark mode ink `#7CB6F5`; was white + green `#047857`), paper `#F7F8FA`, surface
  `#FFFFFF`, text `#111827`, muted `#6B7280`, line `#E5E7EB`, haldi `#B45309` (due today), red
  `#DC2626` (overdue/blocked), green `#047857` (done) + dark mode. Light is the default theme.
- Task lists are cards (grid on desktop), not rows. SOPs: own item in the desktop side menu,
  a card on Home on phones.
- System font stack ending with "Noto Sans Devanagari", "Nirmala UI".
- Task status: a plain, flat **status tag** (top-right corner of a task card; no tilt, no stamp
  look — owner, 2026-11-27, replacing the earlier tilted "rubber-stamp" signature) — only for
  task status, `src/components/stamp.tsx` (component name unchanged; the look is not a stamp
  anymore). The word is always shown, so colour is never the only signal.
- A small consistent "AI" label on AI content.
- Cards, bottom sheets, toasts, 560px app column on desktop.
- App icon: the Malkansview logo mark (blue ring + rising graph with arrow).

## GitHub workflow

- One branch per phase (`phase-0-setup`, `phase-1-database`, …), small commits, push, open a pull
  request with a summary; the owner merges after review. **Never force-push main.**
- `data/private/`, `.env*` and any personal data are git-ignored.
- Keep README (setup for a non-expert), CLAUDE.md (current phase + decision log) and `docs/`
  updated in each PR.

## Quality bar

ESLint, Prettier, strict types, zod everywhere, friendly errors in the user's language.

- **Vitest:** permissions for every access level, IST dates, task service, approvals, AI tools
  refusing what permissions refuse, provider switching, Drive permission checks.
- **Playwright:** Google/magic-link sign-in (mocked), member sees only allowed tasks, lead assigns →
  member notified → done → lead notified, member can't assign to a peer, no delete anywhere,
  real-time chat, photo → AI suggestions → confirm → tasks, language switch, each dashboard shows
  the right sections for each access level.

## Phases (one at a time; plan first; wait for OK; finish with checks, PR and a simple summary)

0. Setup: Next.js app, tooling, folders, design tokens + Stamp on `/dev/ui`, next-intl, local
   Supabase, `.env.example`, `.gitignore` (incl. `data/private`), README; first PR.
1. Database (all migrations), sign-in (Google + magic link with allowlist), people, teams, access
   levels, RLS, fake seed, team CSV import, admin People screen, 4-tab app shell. Push migrations to
   "taskhub" after approval.
2. Tasks, approvals and the five dashboards.
3. Messaging (real time, team groups, announcements, custom groups, make-task-from-message, ask
   another team).
4. Files with Google Drive (system account OAuth) + Supabase Storage fallback, previews,
   permissions.
5. Notifications and installable PWA.
6. AI core: provider layer, ai_settings/ai_runs, AI settings + usage screens, Task Assistant with
   tools, smart task creation, voice notes.
7. AI features: photo → tasks, PDF help, translate, catch me up, meeting → tasks, daily briefing,
   early warning, weekly insights (with confirmation flow).
8. Knowledge base: documents in Drive, chunking, embeddings, indexer, search_knowledge, ask our
   documents.
9. Scheduled jobs and reports (+ Power BI views).
10. Full Marathi/Hindi, simplicity + accessibility pass, full tests, Vercel deployment guide, pilot
    plan (start with 2 teams), go-live checklist.

## How to work

- After each phase: run lint, typecheck, unit + e2e tests; update docs; push and open the PR; tell
  the owner in simple words what was built, what was tested, what to check by hand, and any
  decision or setting needed from them.

## Open questions (waiting for the owner)

- `OPENAI_MODEL` for photo reading (needed in Phase 6/7).
- Email sending service for production sign-in links (Resend, Brevo, …) — needed before go-live.
