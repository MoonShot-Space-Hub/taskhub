# MV Connect (was MK TaskHub) — project brief for Claude

@AGENTS.md

> This file is the source of truth for how this app is built. It was created from the owner's
> brief of 2026-10-15. When the owner's later instructions differ, they win — update this file.

## Current status

- **Work calendar** (`work_calendar`, `src/lib/workdays.ts`): Mon–Fri working, Sat/Sun off, rows
  override (working Saturday / holiday). Used for NOD, due chips and morning/evening alerts.
- **Current phase:** Version 1.2 task views on branch `v1.2-task-views` (Board / Table via
  `?layout=`, `src/lib/tasks/views.ts`; files on tasks via `task_files` + `files.visibility =
'task'` in the `chat-files` bucket under `tasks/<task id>/`; Activity =
  `src/lib/tasks/activity.ts`). Part 2 (branch `v1.2-labels-watchers`, migration 3200): `labels` (made by
  `canManageLabels`), `task_labels`, `task_watchers` (alerts via `toWatchers` in
  tasks.ts), `saved_views` (query cleaned by `cleanViewQuery`); label/file changes are
  history rows (`label_added/removed`, `file_added/removed`). Before: Version 1.1 fixes (merged) (owner approved the V2 audit
  "BUILD" on 2026-10-29; artifact "TaskHub V2 plan"). Roadmap 1.2 task views → 1.3 search +
  Inbox → 1.4 projects for all → 1.5 channels/threads → 1.6 docs → 1.7 department workflows →
  2.0 AI. One module per PR; change log in [docs/changelog.md](docs/changelog.md).
- **Owner requests 2026-10-30** (branch `v1.3-owner-requests`): ~~SOP stages~~ (moved to
  Projects in 2.2 — SOPs are plain text again); calendar puts done
  tasks on their done day (`calendarDayOf`); "Delete chat" for archived chats =
  `conversation_members.cleared_at` (migration 3300). **No channels** (owner: chat groups
  already cover it) — roadmap 1.5 is threads only, if wanted.
- **Version 1.3** (branch `v1.3-search-inbox`, no DB change): search = `searchEverything`
  (`src/server/search.ts`, session client so RLS decides) behind `SearchProvider`
  (Ctrl + K); Inbox = `/notifications` with `?show=` filters (`src/lib/inbox.ts`); "reply"
  alerts are now stored; side menu groups in `bottom-nav.tsx` (`SIDE_GROUPS`).
- **Version 1.4** (branch `v1.4-projects-for-all`, migration 3400): `projects.team_id`;
  `can_see_project_for(employee, team)` (RLS) = `canSeeProject`; writers =
  `canEditProject` (Super Admin, Admins, Manager, the team's HOD, + AI Automation members on
  their own team's projects); the page shows one team (`?team=`, `projectTeamChoices`).
  Calendar: `calendarDaysOf` spreads open tasks from `start_date` to `due_date`.
- **Version 1.4.1** (branch `v1.4-timeline-milestones`, migration 3500): Timeline =
  `ProjectsTimeline` + `src/lib/timeline.ts` (max 180 days shown); `project_milestones`
  (removed_at, RLS via `can_see_project_for`, writes via `check()` in projects.ts);
  `purge_project` also removes milestones.
- **Version 1.7** (branch `v1.7-trackers`, migration 3600): `trackers` (stages + fields as
  JSON, `stagesSchema`/`fieldsSchema` in `src/lib/trackers.ts`), `tracker_items` (`values`
  JSON cleaned by `cleanValues`), `tracker_item_history` (trigger). Access =
  `can_use_tracker_for` / `canUseTracker`; set up = `canSetUpTracker`. Started from the V2
  brief because the tracker form had no answers.
- **Version 1.6** (branch `v1.6-docs`, migration 3700): `docs` (+ `doc_versions` written by
  trigger, `doc_comments`), access `can_read_doc_for` / `canReadDoc`, `canEditDoc`; text is
  simple Markdown parsed by `src/lib/markdown.ts` and drawn by `DocBody` (never raw HTML).
  Saves are guarded by `baseVersion` (no silent overwrite).
- **Version 2.0** (branch `v2.0-analytics-ai`, no DB change): `/analytics`
  (`src/lib/analytics.ts`); AI layer `src/server/ai.ts` (`aiConfigured`, `featureOn`,
  `underDailyLimit`, `logRun`), assistant `src/server/assistant.ts` (manual tool loop,
  read-only tools + `propose_task`), sentence → task `src/server/ai-smart-create.ts`
  (`messages.parse` + zod). `@anthropic-ai/sdk` 1.3.0 pinned. Automations not built yet.
- **Automations** (branch `v2.0-automations`, migration 3800): `automations` +
  `automation_runs`; `runAutomations()` (src/server/automations.ts) is called after
  `changeStatus` (tasks.ts) and when a tracker item changes column (trackers.ts); never
  throws. Who manages = `canManageAutomation` (src/lib/automations.ts).
- **Version 2.1** (branch `v2.1-owner-requests`, no DB change): project Repeats
  (`setProjectRepeat`; repeated copies keep `project_task_id` + start/end length in
  `makeNextRepeat`); calendar shows project tasks start → end (`loadProjectTasksOf`) and a
  person filter for FOUNDER / SUPER_ADMIN (`?person=`); search Ctrl + F; Add task can go
  under a project task (`loadProjectTaskChoices` → `saveSubTask`); Alt + T opens Add task.
- **Version 2.2** (branch `v2.2-project-flow`, migration 3900): `projects.sop_id` (optional
  SOP to follow) + `projects.flow` (JSON, optional Goal / Plan / Select tool / Execute /
  Verify / Deliver; `src/lib/work-flow.ts` `cleanFlow`). SOPs no longer have stages.
- **Version 2.3** (branch `v2.3-add-task-project`, no DB change): Add task → General work /
  Project work (`loadProjectChoices`: projects I may change + open main tasks) → new sub
  task (`saveSubTask`) or new main task (`saveProjectTask`).
- **Version 2.3.1** (branch `v2.3.1-audit-fixes`, migration 4000): column grants — signed-in
  sessions cannot read `employees.notes` (server reads it: `loadPeopleNotes`) or
  `tool_accounts` plan / price / renewal / credits / notes (server reads them in
  `loadTools(me)`). **A new column on `employees` or `tool_accounts` must be granted to
  `authenticated` in its migration.** One pending more-time approval per task (partial unique
  index). `changeStatus` skips same-status changes; `decideMoreTime` claims the approval first;
  `toWatchers` re-checks `canSeeTask`; daily repeats/reminders use the work calendar.
- **Version 2.3.2** (branch `search-everything`, no DB change): `searchEverything` also finds
  projects, project tasks, sub tasks, docs, tracker items and tools; filters =
  `SEARCH_FILTERS` (src/lib/search.ts); `/tasks/projects?project=<id>` opens that project.
- **Version 2.3.2** (branch `v2.3.2-security-tidy`, migration 4100): `anon` can run no app
  function in `public` (**new functions: `revoke execute … from public, anon`**, grant
  `authenticated` only if row rules or the app need it). Automation "person" targets must
  pass `canReceiveRule`. `/dev/ui` is 404 when `VERCEL_ENV=production`. Monthly meetings via
  `nextMeetingTime`; AI limit counts from India midnight and fails closed.
- **Version 2.4** (branch `v2.4-guide`, no DB change): `/guide` = "How to use TaskHub";
  topics per person from `guideSections` (`src/lib/guide.ts`), words in `guide.*` of
  `messages/en.json` (read with `t.raw`). **When a screen or button name changes, update the
  guide text too** (`guide.test.ts` checks every topic has words).
- **Version 2.5** (branch `v2.5-mv-connect-brand`, no DB change): owner renamed the app
  **MV Connect** (was MK TaskHub) and took the colours from the Malkansview logo: main
  `#24408A` (navy), focus `#0277C5` (blue); icon = the logo mark (`src/app/icon.svg`, PNGs
  made from it). Repo, Supabase and Vercel names stay `taskhub`. Done/overdue colours unchanged.
- **Version 2.6** (branch `v2.6-ai-access-reports`, migration 4200): AI only for Super Admin
  - Admins (`hasAiByLevel`); others ask the Super Admin (`ai_access`, kinds `ai` / `reports`,
    `src/lib/ai-access.ts`, `src/server/ai-access.ts`, screen `/admin/ai`); every AI call checks
    `aiAllowed` on the server. AI reports = `/reports` (`createAiReport`, numbers from
    `summarizeTasks` in `src/lib/ai-reports.ts`, saved as `reports.kind = 'ai_report'`, 10/day).
    Phone layout pass (iOS 16px inputs, home-bar offsets, long links, 44px targets).
- **Version 2.9** (no DB change): Tasks → Import (`/tasks/import`, `validateTaskImport` in
  `src/lib/task-import.ts`, reader `src/lib/xlsx-read.ts`); any bad row → nothing imported.
- **Version 2.10** (migration 4300): Super Admin in every group/team group (`sync_super_admin_groups`,
  triggers; can't be removed/leave). Announcements posters = `announcement_posters` (picked by
  Super Admin, `/admin/announcements`; `can_post_in_for` + `mayPostAnnouncement`). Trainings =
  `meetings.kind = 'training'` + `team_ids`, attendance `meeting_attendees.attended`
  (`markAttendance`), page `/trainings`.
- **Version 2.13** (migration 4600): channels = groups with `conversations.is_channel` (23 seeded,
  Super Admin adds members; "Channels" chip); `PollRefresh` reloads every 45 s; reading a chat marks
  its alerts read (`markRead`); chat box grows; logo files `public/logo.png`, `logo-mark.png`,
  `logo-watermark.png` (chat background `.chat-watermark`); icons made from the real logo.
- **Version 2.16** (migration 4800): Super Admin "Team usage" `/admin/usage` (`loadTeamUsage`,
  src/server/team-usage.ts; status/filters in `src/lib/team-usage.ts`): last sign-in from Auth,
  `last_seen_at`, `employees.app_installed_at` / `app_last_opened_at` (set by
  `AppInstallBeacon` when opened as the installed app), alerts = `push_subscriptions` count.
- **Version 2.17** (no DB change): new tasks (`createTask`, project tasks) may be dated back to
  `earliestNewTaskDate()` = today − `BACKDATE_DAYS` (15, src/lib/dates.ts); calendar "+ Task" per day
  (`AddTaskOnDay`). Moving an existing task's date into the past is still refused.
- **Version 2.18** (no DB change): open chat polls `loadLatestMessagesAction` (newest 30) every 1 s (owner, 2026-11-17)
  when visible + on visibilitychange / online (`CHAT_POLL_MS`, chat-view.tsx; `hasNewFromOthers` →
  markRead); `PollRefresh` is 15 s on `/messages*`, 45 s elsewhere.
- **Version 2.19** (branch `v2.19-given-tasks-speed`, migration 4900 = indexes only): Tasks views
  For me (`ownerId = me`) / I gave (`isGivenBy`, numbers from `givenSummary` in
  src/lib/tasks/model.ts) / My team / All. Add task → Project work → "+ New project"
  (`newProjectTeamsAction` = teams with `canEdit` from `projectTeamChoices`; saves the project,
  then its first main task). Chat: `dropEchoedTemps` (src/lib/chat-merge.ts) removes the
  "tmp-…" copy when my message comes back; `hiddenIds` keeps "Delete for me" hidden; background
  tabs mark read only when visible. App badge = bell + chat unread (`AlertsProvider chatUnread`);
  sw.js never clears it on a push.
- **Version 2.19.1** (no DB change): task name required again (`newTaskInput`, `projectTaskInput`,
  `subTaskInput` → `titleRequired`); `autoTaskTitle` removed; task cards always show the owner's name.
- **Version 2.19.2** (no DB change): old automatic names on project tasks show
  "<project> · <main task>" (`shownTaskTitle` / `isAutoTitle`, src/lib/tasks/project-title.ts,
  used by `toTaskRow`; `TASK_COLUMNS` embeds `project_task:project_tasks(title, project:projects(name))`).
- **Version 2.20** (branch `v2.20-training-library`, migration 5000): owner (2026-11-23): trainings are
  documents, not meetings. `trainings` (team_id null = everyone, title, `problem`, `body` = steps,
  link, PDF at `trainings/<id>/…` in `chat-files`, version, archived_at); read = `can_read_sop_for`;
  write = `canEditTraining` (src/lib/trainings.ts: AI Automation team via app setting `tools_team`
  - Super Admin); server src/server/trainings.ts, page `TrainingsView`, PDF `/api/trainings/<id>/pdf`.
    "New training" meetings removed from the UI; old `meetings.kind = 'training'` rows kept.
- **Version 2.21** (migration 5100): training template `needs`, `steps` (JSON cards {text, image},
  `trainingStepsSchema` / `readSteps`, pictures `trainings/<id>/steps/…` via `/api/trainings/<id>/steps/<n>`),
  `mistakes`, `done_when`; `training_assignments` (team or person, `due_date`, removed_at) →
  `assigneesOf`; `training_completions` ("I've completed it", own rows only by RLS); progress =
  `trainingProgressScope` + `progressByTeam` (server reads with service client). Alerts
  `training_assigned(_due)`, `training_updated`, `training_due` (tick morning job "training_due").
- **Version 2.22** (migration 5200): chat speed. The open chat's 1 s check is a GET
  `/api/chats/<id>/latest` (server actions run one at a time and made Send wait);
  `markReadAction(id, refreshList)` redraws the list / badge at most every 15 s from the open
  chat (`markReadNow`); `hasGap` (chat-merge.ts) shows the newest page + "Load earlier" after a
  long time away; `my_conversations().unread` skips deleted and "Delete for me" messages.
- **Version 2.23** (migration 5300): `loadMessagesPage` = token checked locally + membership and
  messages read together (2 trips); `MY_CHANGE_WINS_MS` / `noteMyChange` keep my star, reaction,
  edit or delete for 3 s against older fetched copies; `storage_usage()` kind `trainings`;
  `TaskRow.needsName` (old auto name outside a project) → "Add a name" chip on the card.
- **Version 2.24** (branch `v2.24-simpler-home`, no DB change): Home drops its "How to use
  MV Connect" / Analytics / Team trackers quick-link cards (SOPs stays); Analytics and Team
  trackers moved to the Me screen (`src/app/(app)/me/page.tsx`) next to Trainings/Tools, so
  phones keep one-tap access. First of the owner's 2026-11-24 nine-item request list; build
  order agreed: 3 → 1 → 8 → 4 → 7 → 9 → 6 → 5 → 2.
- **Version 2.25** (branch `v2.24-management-dashboard`, no DB change): the Manager
  (Devang) and Admin/Founder (Vishal, Meghana) Home dashboards are now just "All teams" +
  "Workload by person" (`isManagementSimple` in `src/app/(app)/page.tsx`) — the this-week
  KPI strip (`OwnerKpis`), "Top risks" and the routine-by-team table are Super Admin only
  now. HR Admin's dashboard is unchanged. Item 1 of the owner's 2026-11-24 list.
- **Version 2.26** (branch `v2.24-fewer-side-buttons`, no DB change): the side menu (and the
  matching links on the Me screen) leave out Trackers for someone with no tracker they may
  use, and Automations for someone who cannot set up a rule for any team
  (`sideGroups()` in `src/components/bottom-nav.tsx`, `showTrackers`/`showAutomations` computed
  in `layout.tsx` and in `me/page.tsx`). Every other side-menu link (including Guide) stays for
  everyone, since each of those pages always has something useful to show (a chat, an
  "ask for access" form, or an empty state with an action). Item 8 of the owner's
  2026-11-24 list.
- **Version 2.27** (branch `v2.24-tools-hide-from-employees`, no DB change): Tools &
  Credentials (`/tools`) is for keepers, HR Admins and HODs now — `canSeeToolsList`
  (`src/lib/permissions.ts`), guarded by `src/app/(app)/tools/layout.tsx` (`notFound()`
  for anyone else) and left out of the Me screen and search (`src/server/search.ts`). A
  plain Employee no longer sees the page, the menu link or a search result for a tool.
  Seeing a login directly and deciding requests stays keeper-only (`isToolsKeeper`),
  unchanged. `tool_access_approved/declined/revoked` and `tool_suggestion_*` alerts to a
  non-keeper now link to `/me` instead of `/tools`. Item 4 of the owner's 2026-11-24 list.
- **Version 2.28** (branch `v2.24-full-profile`, no DB change): the Me screen shows more by
  role, from data the app already has — anyone with `hasCompanyView` (Super Admin, Admins,
  Manager, HR Admins) sees company-wide numbers (people, teams, HODs); a HOD also sees
  their own team(s) with headcount (`src/app/(app)/me/page.tsx`). Item 7 of the owner's
  2026-11-24 list.
- **Version 2.29** (branch `v2.24-sop-visibility-floor`, migration 5400): `sops.visibility_floor`
  (`HOD`/`MANAGER`/`ADMIN`, null = today's behaviour) narrows an SOP further than its
  department, set by whoever can already edit it (`SOP_VISIBILITY_FLOORS` in
  `src/lib/sops.ts`). Enforced in the "Read SOPs" policy via `sop_floor_rank_for()` (ranks
  effective level: Employee 0, HOD 1, Manager 2, HR Admin 3, Admin/Super Admin 4) and
  `can_edit_sop_for()` (an editor always reads their own SOP, even below its floor). The
  shared `can_read_sop_for()` (also used by Trainings) is untouched. Item 9 of the owner's
  2026-11-24 list.
- **Version 2.30** (branch `v2.24-archive-groups`, migration 5500): `conversations.archived_at`
  (company-wide, separate from `conversation_members.archived_at`, which is per-person) —
  Manager, Admin (Founder) and Super Admin archive a custom group for everyone
  (`groupPowers().archive` in `src/lib/permissions.ts`, `setGroupArchived` in
  `src/server/groups.ts`); it drops off every other member's chat list
  (`my_conversations()`) but a leader who is still a member keeps seeing it, to restore
  it later. HR Admins also rename a custom group now (`groupPowers().rename`,
  TypeScript-only). Team groups and "All HODs" stay un-renameable and un-archivable.
  Item 6 of the owner's 2026-11-24 list.
- **Version 2.31** (branch `v2.24-super-admin-access-screen`, no DB change): `/admin/access`
  (`AdminAccessPage`, `loadAdminAccessOverview` in `src/server/admin-access.ts`) — Super
  Admin only, additive: access levels read-only (links to `/admin/people` to change one),
  AI access via the existing `AiAccessAdmin` component (reused as-is), tool requests and
  suggestions via the existing `AccessRequests` component (reused as-is), and a new "who
  has tool access" list (`src/components/admin/tool-access-by-person.tsx`) with "Take
  back" using the existing `revokeToolAccessAction`. No new grant/revoke logic — every
  write goes through the same functions Admin → People/Tools/AI already use. Item 5 of
  the owner's 2026-11-24 list.
- **Version 2.32** (branch `v2.24-super-admin-switch`, migration 5600): Super Admin
  "switch view" — Admin → Access & grants → "Switch view" picks any other active,
  non-hidden person (never another Super Admin or SYSTEM) and acts as them, fully, until
  switching back; a banner stays on every page (`src/components/layout/impersonation-banner.tsx`,
  in `src/app/(app)/layout.tsx` so it survives even an `/admin` 404 while switched). New
  table `impersonation_sessions` (one active row per Super Admin, never deleted) is the
  complete record of who switched to whom and when — individual task/chat rows made
  while switched show the person switched to, exactly as if they had acted themselves
  (owner's choice: session-level audit, not a second actor on every row). The only two
  functions this touches: `current_employee_id()` (every RLS policy in the app) now
  resolves to the person switched to, and a new `my_impersonation_status()` always
  reports the real signed-in person, switch or not. `getCurrentEmployee()`
  (`src/lib/session.ts`) reads by `current_employee_id()` rather than the raw signed-in
  user, so every existing server function and permission check automatically sees the
  switched-to person's own access — no other function changed. `canSwitchAccount` /
  `canBeSwitchedTo` in `src/lib/permissions.ts`; `src/server/impersonation.ts`; actions
  in `src/app/actions/impersonation.ts`. Item 2 of the owner's 2026-11-24 list — the
  last one.
- **Version 2.33** (branch `v2.24-switch-shortcuts-menu`, no DB change): follow-ups the
  owner asked for after trying 2.32 — "Switch view" is also a button on Home and Ctrl + H
  from anywhere (`SwitchAccountProvider` in `src/components/admin/switch-account-provider.tsx`,
  mirrors `SearchProvider`'s Ctrl + K), its people picker filters by access level
  (Employee/HOD/Manager/HR Admin/Admin, multi-select; `switchCandidatesFrom()` in
  `src/server/impersonation.ts`, shared with `/admin/access`), and the side menu drops
  Analytics, and Assistant/AI reports unless personally granted, for an Employee or HOD
  — Manager, HR Admin, Admin and Super Admin are unaffected
  (`src/app/(app)/layout.tsx`, `src/app/(app)/me/page.tsx`).
- **Version 2.34** (branch `v2.24-people-level-filter`, no DB change): Admin → Members now
  also filters by access level (Employee/HOD/Manager/HR Admin/Admin/Super Admin,
  multi-select, same chip style as the Switch view picker) alongside the name/email
  search, in `src/app/(app)/admin/people/people-manager.tsx` — filters `effectiveLevel(p)`
  against the chosen set before the existing team grouping runs.
- **Version 2.34.1** (branch `fix-switch-view-password-trap`, no DB change): fixed
  `(app)/layout.tsx`'s "must change password" redirect, found live in production (owner
  tried Switch view, it ended within seconds both times) — it fired for whoever
  `current_employee_id()` resolved to, so switching to view/act as someone who still had
  a starting password sent the Super Admin to `/change-password` too, a route with no
  `ImpersonationBanner` and no way back; submitting it would have changed the real
  person's password. Now gated on `!me.actingSuperAdmin` as well.
- **Version 2.35** (branch `fix-home-no-own-tasks`, no DB change): Super Admin and
  Management (Manager, Admin/FOUNDER — `noOwnTasks` in `src/app/(app)/page.tsx`) no
  longer see the personal "Due today / Overdue / Done this week" tiles or "My work
  today" on Home, since neither owns tasks themselves (owner, 2026-11-25); assigning
  and managing everyone else's tasks is unchanged.
- **Version 2.36** (branch `v2.36-multi-role-switch`, migration 5700): multiple roles
  for one person. The Super Admin ticks extra access levels (`SWITCHABLE_LEVELS` —
  never Super Admin itself) a specific person may use, in Admin → Members → edit
  person → "Also allow switching to" (`role_grants`, `canGrantRoles` /
  `canBeGrantedRoles` in permissions.ts, `src/server/role-grants.ts`,
  `setRoleGrantsAction`). That person gets a "Switch role" button on Home
  (`RoleSwitchButton`) and switches with `switch_my_access_level()` (SQL, security
  definer, checks `role_grants` itself — always the real signed-in person via
  `real_employee_id()`, never while a Super Admin is only switched to view/act as
  them) — it changes `employees.access_level` for real, so dashboards, the side menu
  and Row Level Security all follow with no other code changes, exactly as if they
  held that level. `employees.home_access_level` remembers their level before their
  first switch; `RoleSwitchBanner` shows and offers a way back whenever they're away
  from it. `role_switches` keeps every switch forever.
- **Version 2.36.1** (branch `fix-missing-column-error-swallowed`, no DB change —
  migration 5700 itself was pushed as part of this incident fix): Version 2.36 was
  merged/deployed before its migration ran, so `getCurrentEmployee()`'s read of the
  not-yet-existing `home_access_level` column failed, and — because that error was
  never checked — sent everyone to `/not-allowed` ("ask your admin to add you").
  **Lesson: push a feature's migration before merging code that depends on it, not
  after.** `getCurrentEmployee()` (session.ts) and `signInWithPassword` (actions/
  auth.ts) now `console.error` a real Supabase error instead of treating it the same
  as "not allowed".
- **Version 2.36.2** (migration 5800, no code change): migration 5700 broke sign-in
  again — it added `employees.home_access_level` but never granted it to
  `authenticated` (this project's own rule: **a new column on `employees` or
  `tool_accounts` must be granted to `authenticated` in its migration** — missed
  here). Every `getCurrentEmployee()` read lists that column, so Postgres refused
  the whole row with "permission denied for table employees," indistinguishable
  from "not on the team list" without the 2.36.1 logging fix, which is what caught
  it. Fixed with `grant select (home_access_level) on employees to authenticated`.
- **Version 2.37** (no DB change): Home's heaviest sections for Super Admin / Manager
  / Admin (Founder) / HR Admin — company KPIs, all-teams table, workload,
  people-access, routine-by-team — moved out of Home's own request into
  `src/server/home-dashboard-summary.ts` (`loadDashboardSummary`), served by
  `GET /api/home/dashboard-summary` and fetched client-side by
  `DashboardSummarySection` a moment after the page loads. Built and verified while
  diagnosing Cloudflare's free-plan CPU-time limit (Home's company-wide queries and
  number-crunching were tripping it for these roles); a real improvement for every
  host, not just Cloudflare.
- **Version 2.38** (migration 5900): the app also runs on Cloudflare Workers (free
  plan, OpenNext adapter) at `https://connect.mymoonshot.in`, alongside Vercel (kept
  live as a backup). `src/proxy.ts` (Node.js middleware) isn't supported by the
  adapter yet, so the Cloudflare build (`npm run build:cloudflare` on
  `spike-cloudflare-opennext`) builds without it — every protected page's own
  `getCurrentEmployee()` redirect already covers sign-in, so nothing is actually
  unprotected. `call_app_tick()` (the 5-minute scheduled tick) now posts to
  `https://connect.mymoonshot.in/api/cron/tick` instead of the Vercel URL.
- **Version 2.39** (no DB change): fixed Cloudflare's free-plan CPU-time limit
  (Error 1102) hitting even `/sign-in` — `src/app/layout.tsx`'s
  `<NextIntlClientProvider>` (no `messages` prop) was serializing the ENTIRE
  `messages/en.json` (~121 KB) into every page, public pages included; real
  CPU-bound work that was pushing total render time over the 10 ms/request free-tier
  limit. The root layout now passes only `["common", "errors", "signIn",
"changePassword"]` (what `/sign-in`, `/change-password`, `/not-allowed` and
  `/auth/callback` need); `(app)/layout.tsx` nests its own
  `<NextIntlClientProvider messages={await getMessages()}>` around the whole
  signed-in app, unchanged for everyone inside it. Verified against real traffic on
  `connect.mymoonshot.in` via `wrangler tail` (zero CPU errors afterwards) — a real
  free-tier fix, no plan upgrade (owner, 2026-11-26: "keep trying free-tier
  optimizations").
- **Version 2.40** (migration 6000): fixed Switch role (Version 2.36) having no way
  back — `switch_my_access_level()` only ever allowed switching to a level an admin
  granted via `role_grants`, and the admin screen deliberately never lets someone be
  granted their own home level, so nobody could self-service their way back to it once
  away. It now also always allows switching to
  `coalesce(home_access_level, access_level)`. `page.tsx`'s `RoleSwitchButton` levels
  list now always includes `me.homeAccessLevel` too, so the way back never disappears
  even if every granted level is later revoked while someone is away from home. Found
  auditing the feature at the owner's request (2026-11-26).
- **Version 2.42** (migration 6100): Notes folders — `notes.parent_id` (self-reference,
  `check (parent_id is distinct from id)`) + `notes.is_folder`; a folder is just a note
  row (`src/server/notes.ts`: `createFolder`, `renameFolder`, `moveNote` with a cycle
  guard via `ancestorsOf`). Reads split: `loadSubfolders` / `loadFolderNotes` (one
  folder's direct children, `/notes?folder=<id>`) vs `loadMyNotes` (Home's flat
  preview, real notes only) vs `loadNotes` (single note / "download all", also real
  notes only). `src/components/notes/notes-list.tsx`: breadcrumbs, folder rows
  (rename in place), "New folder", and a "Move" picker on every note. Item 7 of the
  owner's 2026-11-26 audit.
- **Version 2.43** (no DB change): the Manager's dashboard simplified to a
  decision-maker's view — no personal Routine card or "Workload by person" on Home,
  no "People (most open work first)" on Analytics (Teams stays), no Team
  trackers/Automations/AI reports on Me, no plan prices on Tools & Credentials
  (`seePrices` in `src/server/tool-queries.ts` excludes MANAGER), and
  `canManageAutomation()` (`src/lib/automations.ts`) no longer grants MANAGER rule
  management — an Admin-level task now. Every change is gated on
  `accessLevel === "MANAGER"` specifically; Admin (Founder), HR Admin and Super Admin
  dashboards are untouched (owner, 2026-11-26, a separate dictated follow-up to the
  main audit list, scoped explicitly to "manager level").
- **Version 2.44** (no DB change): a follow-up to Version 2.43 — the Manager's side
  menu / Me screen trimmed to just Home, Tasks, Notes, Messages (the five everyday
  places, unchanged), Trainings, SOPs, Me and Guide. New `show.inbox` / `show.calendar`
  / `show.docs` flags in `bottom-nav.tsx`'s `sideGroups()`, all `false` for MANAGER
  (`(app)/layout.tsx`); Analytics, Assistant and Tools & Credentials also now hidden
  for MANAGER on `me/page.tsx` (`showTools` previously stayed true after Version
  2.43 — this closes that). Home also drops the Today and My Notes cards for MANAGER
  — only approvals/requests and team/project progress remain. Owner, 2026-11-26: "I
  want only pages home, messages, training, sop and me and guide thats it... in home
  remove today and my notes also only approval kind of." Read Tasks/Notes (the
  golden-rule five buttons) and Me's basic account items (People directory, Work
  calendar, Change password) as out of scope for this trim — confirm with the owner
  if that reading is wrong.
- **Version 2.45** (no DB change): the Version 2.44 reading above was too cautious —
  owner: "remove task and notes also and ai assistant also." `bottom-nav.tsx`'s
  `BottomNav` now takes `hideTabs` (`(app)/layout.tsx` passes `["tasks", "notes"]` for
  MANAGER), so its phone bottom bar is 3 buttons (Home, Messages, Me) instead of the
  usual 5; the grid class stays a literal `grid-cols-5` with a `twMerge`'d
  `grid-cols-3` override, so `phone-layout.test.ts`'s static scan still sees a
  column rule. `sideGroups()` gained `show.tasks` / `show.notes` for the matching
  desktop entries. Home's "Ask assistant" button is also gone for MANAGER
  (`page.tsx`). The `/tasks` and `/notes` pages are unaffected and still reachable
  through tiles and links (e.g. Home's numbers) — only the standing nav buttons are
  gone.
- **Version 2.46** (no DB change): the Manager's desktop side menu is one open list
  now, no group headers — `sideGroups()` takes a `flat` argument, returning a single
  `{ key: "" }` group (Home, Messages, SOPs, Trainings, Me, Guide, in that order)
  instead of the usual My work/Talk/Knowledge/You split; `SideNav`'s render skips the
  header `<p>` when a group's `key` is empty. `(app)/layout.tsx` passes
  `flatMenu={isManager}`. Owner, 2026-11-26: "dont keep category like talk my work
  knowledge and you all in one keep it open only."
- **Version 2.47** (no DB change): `loadMyConversations()`
  (`src/server/message-queries.ts`) now drops `kind === 'announcement'` rows for
  MANAGER before mapping — the one function behind the Messages chat list, the
  forward/share picker, the starred page and search's chat results, so "All staff –
  announcements" disappears from all of them at once, not just the list. Reading /
  posting rules (`mayPostAnnouncement`) are unchanged; a Manager with unread messages
  there before this shipped keeps counting toward the bell/chat badge regardless,
  since `my_unread_count()` isn't kind-aware — a known, accepted gap, not a DB
  change for now. Owner, 2026-11-26: "remove msg to malkansview [confirmed: the
  company-wide channel] keep like msg to hod team keep it like that" — confirmed
  "hide it completely," not read-only.
- **Version 2.48** (no DB change): simpler for the Employee and HOD too, plus chat
  gets any file type. `ListCalendarSwitch` (`src/components/planner/list-calendar-switch.tsx`)
  shows only List/Board/Calendar for MEMBER/LEAD (`effectiveLevel`), never
  Table/History/Projects; Management and above keep all six. `(app)/layout.tsx` drops
  Docs from the side menu for `isEmployeeOrHod`; `me/page.tsx` drops Tools &
  Credentials and Automations for an HOD specifically (`isHod`), but a plain Employee
  who is genuinely an AI Automation team keeper keeps Tools, since
  `canSeeToolsList`/`isToolsKeeper` are unchanged for them. `canManageAutomation()`
  (`src/lib/automations.ts`) is now Admin (Founder) / Super Admin only for everyone —
  an HOD no longer manages their team's rules either (existing rules still fire;
  `rulesFor()` doesn't check this). `isAllowedMime()` (`src/lib/chat-files.ts`) always
  returns true now — chat, Notes and task files share this one function, so all three
  accept any file type; only `MAX_FILE_BYTES`/`MAX_NOTE_FILE_BYTES` still limit size.
  Owner, 2026-11-26: "from hod section reduce this only keep 3 which are best...
  remove docs section and tool cred from me and automation also... same goes for
  employee... make sure in msg all type of files go."
- **Version 2.49** (no DB change): another simplification round. `(app)/page.tsx`:
  `simpleHome` (Employee/HOD/HR Admin) drops the Routine card and caps
  `ProjectsCard` at the 3 newest (`latestOnly` prop, sorts by `createdAt` instead of
  worst-first — `projects-card.tsx`); Inbox is also gone for them
  (`showInbox` in `(app)/layout.tsx`). Notes' "Reminders" shortcut is gone for the
  same three levels plus the Manager (`showReminders` prop threaded from
  `notes/page.tsx` into `NotesList`). The Manager specifically: Home drops Approvals
  (`!isManager` guard) and "Ask another team" (`AddTaskButton` and `AskTeamButton`
  split so "Assign task" stays), the phone SOPs card on Home is gone, and
  `sideGroups()`'s `flat` branch drops SOPs and Trainings too (down to Home,
  Messages, Me, Guide). Owner, 2026-11-26: "remove reoutine, from home and notes
  also on top all the projects of the team only top 3 latest remove indox, for all
  emloyes and hod... form manger: remove approvals and ms malkansview, and ask
  anotjer team remove sop and let them create to sop same goes for the traning...
  for hr admin team same as employe."
- **Version 2.50** (migration 6200): Tasks' "I gave" renamed to "Given"
  (`taskList.views.given`, guide text updated too); the label chips and `SavedViews`
  now share one row (`SavedViews` renders its chips with no wrapping `<div>` — the
  caller in `tasks/page.tsx` supplies the single shared row). SOPs: `canEditSop()`
  (`src/lib/sops.ts`) now also allows any team member (`actor.teamIds`), not only its
  HOD (`leadTeamIds`); `can_edit_sop_for()` mirrors this in the database (used by the
  "Read SOPs" floor-bypass; there's no SOP write RLS policy — writes go through the
  service-role server actions, gated by this same TypeScript function). Fixed a real
  bug: `showAssistant` in `(app)/layout.tsx` and `me/page.tsx` didn't check
  `aiConfigured()`, so "Assistant" showed in the menu with no working AI API behind
  it — Home's own "Ask assistant" button already checked this. Owner, 2026-11-26:
  "its looking to messy and change the wording to dont keep it like i gave... let
  sop add anything everyone one can add sop and drop ask assitant from everywhere
  there is no ai api so fix this."
- **Version 2.51** (no DB change): Tasks' Open/Overdue/Blocked/Finished chips became
  one `<select>` (`ShowFilterSelect`, `src/components/tasks/show-filter-select.tsx` —
  a client component so changing it can `router.push` the matching `href`, built the
  same way the chips' own `href`s were). The label filter row (`labels.length > 0 &&
…`) is removed from `tasks/page.tsx` outright, for every role — labels are still
  shown and assignable on a task itself, and a saved view that already includes
  `label=…` in its query still filters correctly (the underlying filter logic is
  untouched, only this row's UI is gone).
- **Version 2.52** (no DB change): Version 2.50's `aiConfigured()` gate on Assistant
  wasn't enough — owner: "you didnt remove ask assistant from everywhere." It's
  unconditional now: `showAssistant = false` in both `(app)/layout.tsx` and
  `me/page.tsx` (no longer reads `aiConfigured()`/`aiAccess.ai` at all), Home's own
  "Ask assistant" button is removed outright (`page.tsx`), and a new
  `assistant/layout.tsx` calls `notFound()` unconditionally so visiting `/assistant`
  directly shows nothing either. All reversible later — flip the three flags back
  and remove the layout guard once there's a real AI API.
- **Version 2.53** (no DB change): a correction to Version 2.49 — the Manager's flat
  menu (`sideGroups()`'s `flat` branch in `bottom-nav.tsx`) keeps SOPs and Trainings
  after all: Home, Messages, SOPs, Trainings, Me, Guide. The phone-only "SOPs"
  quick-link card on Home (`page.tsx`) is unconditional again too. Owner, 2026-11-26:
  "let sop and traning session be there for manager level people."
- **Version 2.54** (branch `v2.24-audit-simplification`, no DB change): the bulk of
  the owner's 2026-11-26 audit, approved after an interactive checklist and a
  follow-up voice note. **Gone everywhere, Founder and Super Admin included**
  (`canManageAutomation()` in `src/lib/automations.ts` now always returns `false`;
  `showAiReports`/`showTrackers` hardcoded `false` in `(app)/layout.tsx` and
  `me/page.tsx`) — AI reports, Team Trackers, Automations. Nothing underneath is
  deleted: automations already set up keep firing (`runAutomations()` untouched).
  HR Admin also loses Docs from the side menu (`showDocs` in `layout.tsx`). **Two
  duplicates fixed:** Trainings no longer shown twice (dropped the `MenuLink` in
  `me/page.tsx`, stays reachable from the side nav); the Me screen's read-only
  People link is now "People directory" (`messages/en.json` `me.people`), distinct
  from Admin → "Members". **Home page** (`(app)/page.tsx`): Ask another team and
  the general "Message lead" button are gone for everyone; the HOD keeps one fixed
  way to reach the Manager (`{level === "LEAD" && approverId && ...}`, reusing the
  approver chain, no dropdown) — owner: "don't keep any message thing on the home
  page. Let them message from their message section... keep only Devang sir,
  message Devang sir." "My work today", "My team" snapshot (Employee), and
  Team progress / Needs attention / Team routine (HOD) are deleted outright. Today
  card now Employee-only; My Notes card gone for Employee/HOD/HR Admin; Approvals
  section gone for HOD/HR Admin too. **Tasks** (`(app)/tasks/page.tsx`): the For
  me/Given/My team/All tabs became one dropdown (`ViewFilterSelect`, same pattern
  as the existing status dropdown) next to it, for every role. **Manager can now
  assign a training to a team**: new `canAssignTraining()` in `src/lib/trainings.ts`
  (everyone who can edit, plus the Manager) — the team-assignment UI already
  existed, only the permission was missing; `canEdit`/`canAssign` are now separate
  fields on `TrainingsPage`, and `TrainingCard` shows Assign to whoever passes
  `canAssign` but Edit/Archive only to `canEdit`. **Left for later, not approved
  yet:** the Founder's missing Admin screens, the `/admin/access` duplication, and
  the Messages layout pass.
- **Version 2.55** (branch `v2.25-manager-team-assign-superadmin-portal`, no DB
  change): three follow-ups from the same 2026-11-26 audit, dictated separately.
  **Manager's "Assign a task" is team-based now**: a new, simplified form (What,
  Team, a plain date — no General/Project-work choice, no person picker, no
  priority/repeat/details) replaces the usual one only for the Manager's own plain
  "Assign a task" entries (`managerSimple` in `new-task-sheet.tsx`; a message- or
  request-to-task conversion still uses the full form). `assignTaskToTeam()`
  (`src/server/tasks.ts`) gives the task to the team's HOD (`team_leads`, first
  active one) as owner and adds every other active team member as a
  `task_watchers` row, so the whole team gets the alert — owner: "select the team,
  and according to that HOD and to that team members the task will be assigned
  automatically... everyone goes the message." A team with no HOD refuses with a
  clear error instead of guessing an owner. **Messages gets a WhatsApp-style
  resizable split** (`MessagesShell` in `messages-shell.tsx`): a draggable divider
  between the chat list and the open chat, clamped 260–480px, remembered per
  device in `localStorage` (`useSyncExternalStore`, the same pattern already used
  for the Projects view toggle) — owner: "I want... a section where I can click
  and I can drag it left side, right side... Same like WhatsApp." **Super Admin
  becomes a pure admin portal**: Home drops Routine, Today, My Notes and Approvals
  for that account specifically (Founder keeps all four), and its
  `DashboardSummarySection` keeps only "All teams" — no KPIs, routine-by-team, top
  risks or workload (`dashboard-summary.tsx`). Side menu loses Inbox and Docs for
  Super Admin only. The Admin index (`(app)/admin/page.tsx`) drops its "AI access"
  card and gains "Tools & Credentials" instead; `/admin/ai` and the embedded AI
  access section on `/admin/access` are removed outright (no AI feature left to
  grant access to); Super Admin's Me screen drops the People and Tools &
  Credentials links, both now reached only through Admin. Owner: "super admin is
  like a this account will not used by anyone... let the super admin have the
  complete access overall."
- **Version 2.56** (branch `v2.26-training-tracker`, no DB change): a fourth
  follow-up from the same 2026-11-26 dictation — "in training also keep it very
  simple and make sure like everyone does and let the super admin track that."
  The per-training `Progress` component a trainer already sees (one card at a
  time) was already the right data, just not in one place; the Super Admin now
  gets a company-wide **Training tracker** (`/admin/trainings`,
  `loadTrainingTracker` in `src/server/trainings.ts`, a new card on the Admin
  index) listing every training with assignments, worst gaps first, with the
  pending people named outright rather than just counted. Gated by
  `isSuperAdmin` — nobody else gets this route. Reviewed the existing
  `trainings.*` wording (placeholders, hints) against "which can understand by
  anyone": it was already plain, example-led language, so no copy changes were
  needed there.
- **Version 2.57** (branch `v2.26-remove-shortcuts`, no DB change): owner, 2026-11-26:
  "remove the short cut which are mention" — the four keyboard shortcuts added across
  earlier versions (Ctrl + K / Ctrl + F for search, Ctrl + H for Switch view, Alt + T /
  Ctrl + Z for Add task) are gone; every one of those still works from its own button,
  only the keyboard listener is removed (`src/components/search/search-dialog.tsx`,
  `src/components/admin/switch-account-provider.tsx`,
  `src/components/tasks/task-sheet-provider.tsx`). Guide text and code comments that
  named these shortcuts are updated to match.
- **Version 2.58** (branch `v2.27-no-management-row`, no DB change): the "All teams"
  table (`DashboardSummarySection`, `loadDashboardSummary` in
  `src/server/home-dashboard-summary.ts`) no longer lists "Management" — it's the
  owners' own team, not a department doing real work, so it never belonged in a
  workload table. Filtered by `slug !== "management"`; `topRiskTeams` (derived from
  the same list) drops it too, automatically. Owner, 2026-11-27, from a screenshot of
  the Super Admin's Home: "in this table there should me no management row remove
  that."
- **Deploy after every merge, both sites — Cloudflare is now the primary one:** owner,
  2026-11-27: "make sure everything will be deployed on the both site from now"; owner,
  2026-11-28, after the Version 2.72 incident: "my complete code will be host on
  cloudflare from today onwards." Vercel auto-deploys on merge (when its account isn't
  blocked); Cloudflare does not — after merging a PR, always run the Cloudflare build +
  deploy (see "Version 2.38" above for the steps, and the `.env.local` rule just above
  — copy it into the worktree every time, no exceptions). Cloudflare going down is now
  the thing that matters most; Vercel is the backup, not the other way around.
- **Version 2.59** (branch `v2.27-shortcut-labels`, no DB change): follow-up to
  Version 2.57 — removing the keyboard listeners wasn't enough, the visible
  "Ctrl F" / "Ctrl H" badges were still shown on the search button
  (`SearchButton` in `src/components/search/search-dialog.tsx`) and the
  "Switch view" button (`src/components/admin/switch-view-button.tsx`),
  promising a shortcut that no longer did anything. Both `<kbd>` badges are
  removed; the buttons themselves are unchanged. Owner, 2026-11-27, from a
  screenshot still showing them: "remove the shortcut which are mention from
  every where."
- **Version 2.60** (branch `v2.27-task-kind`, migration 6300): the Manager's
  team-assign form (Version 2.55) gets a two-way tag, `tasks.kind` (new enum
  `public.task_kind`, `'task'` or `'record'`, default `'task'` — no grant
  needed, `tasks` already has the blanket `grant select on all tables in
schema public to authenticated` and isn't a restricted-column table). A
  small Task/Record toggle sits above "What" in `new-task-sheet.tsx`'s
  `managerSimple` branch (same two-button pattern as the existing
  General/Project-work toggle); `assignTaskToTeam()` (`src/server/tasks.ts`)
  saves it as-is. Shown as a small tag on the task card (`TaskItem` in
  `task-list.tsx`) only when it's `'record'` — a plain task stays
  unlabelled. Every other way of making a task keeps defaulting to `'task'`
  unchanged. Owner, 2026-11-27: "2 option type or record like that."
- **Version 2.61** (branch `v2.27-manager-tasks-and-titles`, migration 6400): two
  small follow-ups, same owner message that led to Version 2.60's Task/Record
  tag. (1) Tasks (`(app)/tasks/page.tsx`): the
  Manager no longer sees the view (For me/Given/My team/All) or status
  (Open/Overdue/Blocked/Finished) dropdown boxes — neither makes sense for an
  account that owns no tasks itself — and its default view is now "All" instead
  of "For me" (which would always be empty for it). Owner: "keep same as
  employe[e] and even remove the filte[r] both the box no needed for the manger
  level people." (2) `employees.title` (optional, blank by default): a short
  title shown next to a name — set per person in Admin → People
  (`personTitle`/`personTitleHint` in `messages/en.json`, wired through
  `src/server/people.ts`). The Me screen's People directory
  (`(app)/me/people/page.tsx`) shows it in place of the generic access-level
  badge for owners, when one is set; Admin → People's own list keeps showing
  the real access level, since that screen is about permissions, not titles.
  Nobody is pre-filled — real names/titles are the owner's own data to set
  through the screen, not something to guess in a migration. Owner: "in front
  of vishal sir and meghana mention co founder."
- **Version 2.62** (no DB change): the Manager's Tasks view switcher
  (`ListCalendarSwitch`) is reduced to List/Board/Calendar too, the same three
  Employee and HOD already get (Version 2.48) — Table, History and Projects
  are gone for the Manager specifically; HR Admin, Admin (Founder) and Super
  Admin are unaffected. Owner, 2026-11-27: "reduce the i[cons] same as
  employe[e]." **Found while doing this:** the production database's real
  access levels don't match this file's own documented design — Vishal
  Malkan, Meghana Malkan and Devang Varma are all stored as `MANAGER` (not
  Vishal/Meghana as `FOUNDER`), and Harsh Aade is `MEMBER` (not
  `SUPER_ADMIN`); the actual Super Admin account is named "Malkansview"
  (`ai@mymoonshot.in`). This means the just-shipped "Co-founder" title
  feature (Version 2.61) won't show anywhere yet — it only replaces the
  badge for `FOUNDER`/`SUPER_ADMIN` people, and Vishal/Meghana aren't stored
  at that level. Flagged to the owner; access levels were not changed (a
  change like that needs its own explicit go-ahead, not a side effect of a
  cosmetic request). Owner's answer: "just name tag them vishal and meghana as
  cofounder thats it" — access levels stay as they are.
- **Version 2.63** (no DB change): two more follow-ups. (1) The Manager's Tasks
  list drops the "Overdue" group specifically (`(app)/tasks/page.tsx` filters
  it out of `groupTasks()`'s result when `isManager`) — Due today, Blocked/on
  hold, Next 7 days, Later and Finished are unaffected, and so is everyone
  else's Tasks list. Owner, from a screenshot of the Manager's Tasks tab:
  "remove this from mangere level acces." (2) `vishal malkan`/`meghana
malkan`'s "Co-founder" titles (set directly in the database per the owner's
  "just set the titles for now" — Version 2.61 built the column and the form,
  but nobody is pre-filled by code) weren't visible anywhere, since the Me
  screen's People directory (`(app)/me/people/page.tsx`) only showed a set
  title in place of the badge for the "owners" group (Founder/Super Admin
  level) — and Vishal/Meghana are stored as Manager. Its regular
  team-member rows now show a set title there too (HOD or not), so the
  title the owner actually wants shown — without touching anyone's access
  level, per the owner's explicit answer above — now does.
- **Version 2.64** (no DB change): the Manager's "Record" entry on the
  team-assign form now really records — a mic button (`useRecorder`, reused
  as-is from Notes via `src/components/notes/note-tools.ts`) captures audio;
  since the task doesn't exist yet at record time, the blob is held in
  memory and attached only after `assignTaskToTeamAction` returns its id
  (`prepareTaskUploadAction` + upload + `attachTaskFileAction`, same path
  task photos/PDFs already use — a failed attach doesn't undo the task,
  which was already made). `TaskFiles` (`task-files.tsx`) now plays an
  attached recording inline with `AudioPlayer` instead of a plain download
  link, wherever a task's files show. The regular manual "Add file" button
  on an existing task still refuses audio, unchanged — only this recorder
  entry point produces one. Owner, after being asked to check first: "in
  recording there [is] no way to record it," confirmed wanting "record
  audio, attach to the task."
- **Version 2.65** (no DB change): the Manager's flat side menu
  (`sideGroups()`'s `flat` branch in `src/components/bottom-nav.tsx`) drops
  Trainings and Guide, down to Home · Messages · SOPs · Me. Guide stays
  reachable from the Me screen's own unconditional "Guide" link, as it
  already was; Trainings has no Me-screen link (removed as a duplicate in
  Version 2.54), so the Manager loses standing menu access to it, same as
  it already has for Tasks and Notes (Version 2.45). Owner, 2026-11-27:
  "remove traning manger level ascces... remove guide let it be there in
  the me" — confirmed by asking which of the two to drop: both.
- **Version 2.66** (no DB change): reverted Version 2.63's "Overdue" removal from
  the Manager's Tasks list — `(app)/tasks/page.tsx`'s `TaskGroups` call no longer
  filters `groupTasks()`'s result by role, so the Manager sees every group again
  (Overdue, Due today, Blocked/on hold, Next 7 days, Later, Finished), same as
  everyone else. Owner, 2026-11-27: "add over due in the manager level acces
  which i told you to remove add that again."
- **Version 2.67** (no DB change): the Manager's own "All teams" table (Home)
  shows different columns now — To do / In progress / Done till now / Overdue,
  not the usual Open/Overdue/Blocked/Done this week/On time everyone else
  still sees. `TeamTable` (`src/components/dashboard/parts.tsx`) takes a
  `variant` ("full" | "manager"); `TeamRow` gained optional `todo`/
  `inProgress`/`doneTotal` fields, filled in only for the Manager. "Done till
  now" is a true all-time count — `doneTotalsByTeam()`
  (`src/server/home-dashboard-summary.ts`) reads every done task's `team_id`
  directly (`createSessionClient`, paged with `fetchAll`), since
  `loadVisibleTasks()`'s done tasks are limited to a 21-day-recent window and
  would have undercounted. Founder, HR Admin and Super Admin are unaffected.
  Owner, 2026-11-27, pointing at the column header row: "for manger level
  acces... change this todo, in progress, total projets done till now,
  overdue only this coumn."
- **Version 2.68** (no DB change): two follow-ups to Version 2.67. (1) The
  Manager's "All teams" table column is now labelled "Done" instead of "Done
  till now" (`dash.doneTotal` in `messages/en.json`) — same all-time number,
  shorter label. (2) The Manager's whole Tasks list view is replaced: instead
  of task cards grouped by status, one collapsible row per department
  (`ManagerTeamBreakdown`, `src/components/tasks/manager-team-breakdown.tsx`)
  — HOD name, opens to one row per employee in that department with To do /
  In progress / Done today / Overdue. Reads from `preShowList`
  (`(app)/tasks/page.tsx`, the view/team/label-filtered list from _before_
  the "open"-only show-filter runs, since that filter would have hidden
  done-today tasks). Respects the team chip if one is picked; otherwise
  shows every department except Management. Board and Calendar layouts for
  the Manager are unaffected — only the default List layout changes. Owner,
  2026-11-27, from a screenshot of the Manager's task-card list: "change the
  layout for manger level acces... hod name of that department[,] drop down
  of all the empyes in that departemeent[,] and in front of them 4 column
  To Do, In Progress, Done Today[,] Over due."
- **Version 2.69** (no DB change): two follow-ups to Version 2.68, confirmed live
  from the owner's own screenshot of the new department view. (1) The team chip
  row above the Manager's Tasks list drops "Management" too
  (`(app)/tasks/page.tsx`'s chip filter), matching the department breakdown and
  the Home "All teams" table, which already left it out. (2) Every number in the
  department breakdown (To do/In progress/Done today/Overdue) is now a button —
  `TaskCountCell` (`src/components/tasks/task-count-cell.tsx`) opens a small
  `Sheet` listing the matching tasks by name, tapping one opens it via the
  existing `useTaskSheet()`. A 0 stays plain text, nothing to open. Owner:
  "let the manger level people a[ft]er clicking that specific column row...
  so man[a]ger can see what is there in to do or what is there in due[,] like
  that small pop."
- **Version 2.70** (branch `v2.70-liquid-glass-preview`, no DB change): a preview of an
  Apple-"Liquid Glass"-style look, on three surfaces only so far — a new `glass` utility
  (`src/app/globals.css`, next to `no-scrollbar`) replaces `bg-surface` with a translucent,
  blurred fill plus a faint top sheen, on the Sheet pop-up (`src/components/ui/sheet.tsx`),
  the side and bottom nav (`src/components/bottom-nav.tsx`), and a task card
  (`TaskItem`, `src/components/tasks/task-list.tsx`) — it never touches border colour, so a
  task's status-colour left edge is unaffected. New tokens
  `--glass-bg`/`--glass-sheen`/`--glass-glow` are set for light and both dark branches, same
  pattern as the existing colour tokens; `--glass-bg` is ~55% opaque (light) / ~50% (dark) —
  real transparency, not just a blur, per Apple's own Human Interface Guidelines ("Materials":
  the regular Liquid Glass variant "blurs and adjusts the luminosity of background content to
  maintain legibility... used for components with a significant amount of text, such as
  alerts, sidebars, or popovers") — first pass was too opaque (owner: "I can't see anything
  transparent here... opacity... around 50 to 60%"), fixed after reading that page directly.
  The task status tag (`src/components/stamp.tsx`) also lost its tilt and double border in
  this PR — a flat, coloured-background tag now, same position (top-right of the card), same
  always-shown word; see the Design section above. A soft cursor-follow glow
  (`src/components/glass-cursor.tsx`, mounted once in `(app)/layout.tsx`) sets `--mx`/`--my`
  on whichever `.glass` element is under the pointer; it only ever runs for a mouse with
  hover support (`matchMedia("(hover: hover) and (pointer: fine)")`) and respects
  "reduce motion" — a touch screen never sees it. Owner, 2026-11-27 (paraphrased from voice):
  "apply [Apple's] liquid glass display animation everywhere... in dark mode or light mode,
  both... the cursor... getting the water effect... keep that minimal so it don't over
  contrast or camouflage... apply it everywhere." Given how far this is from the app's own
  "as simple as simple" design rule, and how large "everywhere" is, this PR is a **preview
  only** on the owner's own choice ("Preview on a few key surfaces first") — once approved,
  the same `glass` class is the rollout mechanism for the rest of the app; nothing wider has
  been touched yet. The owner also asked for a full functional QA pass ("act as a backend
  tester") — that comes after the look itself is approved, so a visual change and a
  regression pass aren't reviewed as one. Reviewed live on a Vercel preview deploy of this
  branch (not a standalone mockup) after the owner asked to see it running for real — this
  is also where the Manager's drill-down fix below was found. **Also in this PR:**
  `TaskCountCell` (`src/components/tasks/task-count-cell.tsx`) no longer opens the full task
  panel when the Manager taps a task in the department-breakdown drill-down — the list item
  is no longer a link to `openTask()`, just the task's code/name/due date, same as before
  tapping further. Owner, from a screenshot of the full panel: "don't show this to the
  manager level, this much of detail they can only see what is pending not each one in
  detail."
- **Version 2.71** (branch `fix-cloudflare-cross-request-promise`, no DB change): fixed a
  real Cloudflare-only reliability bug — both Cloudflare domains (`connect.mymoonshot.in`,
  `mvconnect.mymoonshot.in`) were intermittently failing with 500/503 under concurrent
  traffic, worse than the Version 2.39 CPU-limit issue. Caught via `wrangler tail`:
  `"This promise was created by a request that has since ended... settling it after that
request ends is dropped"` — Cloudflare's own `handle_cross_request_promise_resolution`
  safety check refusing to let a promise from one request settle inside another, rather
  than risk it leaking data across them. Root cause: `getCurrentEmployee()`
  (`src/lib/session.ts`) was wrapped in `React.cache()` (request-scoped memoization,
  needed since it's called from ~77 files) but called `redirect("/sign-in")` /
  `redirect("/not-allowed")` _inside_ that cached function — `redirect()` works by
  throwing, so the cache could hold a rejected promise; on a Cloudflare Workers isolate
  serving more than one request at once (never an issue on Vercel's Node runtime, which
  is why this never showed up there), that rejection could apparently be read by a
  different request than the one that created it. Of the app's 6 `React.cache()`-wrapped
  loaders (`src/server/{directory,message-queries,notification-queries,routine-queries,
task-queries}.ts` + this one), only this one called `redirect()` internally. Fix: split
  it into `lookupCurrentEmployee()` (the cached part — now only ever returns a
  `{status: "signed_out" | "not_allowed" | "ok", ...}` value, never throws) and
  `getCurrentEmployee()` (uncached, throws the redirect fresh in whichever request
  actually needs it). Every call site is unchanged — same name, same signature, same
  return type. Owner, 2026-11-27: "cloudflare is not loading" → confirmed via live
  testing → "fix it because mvconnect.mymoonshot.in is out."
- **Version 2.72** (branch `fix-home-role-queries`, no DB change): a second Cloudflare
  incident, 2026-11-28 — `ai@mymoonshot.in` (the real Super Admin) specifically couldn't
  load the app after signing in, on every device/network tried, while every other
  account worked. Two real bugs found and fixed, plus the actual root cause (not a code
  bug at all):
  1. Home (`(app)/page.tsx`) fetched 14 things in parallel on every visit regardless of
     role — `loadVisibleTasks()`/`loadMyRoutine`/`loadMyNotes`/`loadMyLinks`/
     `loadMeetings`/`loadMyReminders()` now skip entirely (resolve to `[]`) for a role
     that will never render that section (computed once from `me` before the
     `Promise.all`, reusing two flags — `showRoutineOrNotes`, `showToday` — in the render
     conditions too, instead of repeating the role checks inline).
  2. `loadDashboardSummary()` (`src/server/home-dashboard-summary.ts`) still
     unconditionally computed `ownerKpis`/`routineByTeam`/`topRiskTeams` for Super
     Admin — including `loadTeamRoutine()` across every active person in the company —
     even though `dashboard-summary.tsx` (the client component) never reads any of
     those three fields; Version 2.55 trimmed the _UI_ to "All teams" only but never
     stopped the _server_ computing the rest. All three are now always `null`; the
     query/loop that built them is gone. This was the single heaviest thing the app
     did, unique to the one account that's rarely used, which is exactly why it had
     never been caught.
  3. **The actual cause of "page couldn't load" after sign-in, on every device:**
     neither of the above — it was `@supabase/ssr: Your project's URL and API key are
required to create a Supabase client!`, a browser-side crash. Every emergency
     Cloudflare deploy this session (including Version 2.71's) was built in a temporary
     `git worktree` for speed, and `.env.local` is deliberately git-ignored (golden rule 8) — so it was never present in any of those worktrees, and `next build` baked
     `undefined` into the client bundle's `NEXT_PUBLIC_SUPABASE_URL`/key. Server-rendered
     pages looked completely healthy (confirmed repeatedly via `wrangler tail`, direct
     `curl`, and a real browser) because SSR doesn't need the browser client at all —
     only a real signed-in visit, which eventually touches a client component that does
     (presence, realtime), actually crashed. **Lesson, now the standing rule for any
     Cloudflare deploy done via a throwaway worktree: `cp .env.local` into the worktree
     before `npm run build:cloudflare` — always**, or the deploy silently ships a broken
     client bundle that looks fine from every server-side check. Confirmed fixed by
     reading the real Supabase project URL back out of the deployed, served JS bundle
     directly (`grep` on `.open-next/assets/_next/static/chunks/*.js`), not just by
     "no errors in the logs."
  4. Also while chasing this: `<SpeedInsights />` (`src/app/layout.tsx`) now only
     renders when `process.env.VERCEL` is set — it has no endpoint on Cloudflare, so
     every page there logged a harmless 404 for it.
     Also found and flagged separately, not a code issue: Vercel's own deployment was
     disabled (`402 DEPLOYMENT_DISABLED`, a billing/account matter only the owner can fix
     in the Vercel dashboard) — unrelated to the Cloudflare bugs above, discovered while
     investigating this incident.
- **Version 2.73** (branch `fix-cloudflare-cross-request-promise` → merged as part of the
  same incident response, no DB change): the Cloudflare-only build files
  (`wrangler.jsonc`, `open-next.config.ts`, `scripts/build-cloudflare.mts`) are now
  permanently on `main` (previously only on a disconnected `spike-cloudflare-opennext`
  branch, which forced every emergency deploy through a throwaway `git worktree` — the
  exact mechanism behind the Version 2.72 `.env.local` incident). `package.json` gained
  `build:cloudflare`/`deploy:cloudflare` for good, plus `@opennextjs/cloudflare`/`wrangler`
  devDependencies and an `allowScripts` allowlist for their native postinstall binaries;
  `.gitignore`/`.prettierignore`/`eslint.config.mjs` ignore the generated `.open-next`/
  `.wrangler` output (lint was otherwise scanning ~26,000 problems in generated code). A
  Cloudflare deploy from here on runs straight from the real checkout, which always has
  `.env.local` — no worktree, no copy step, no way to repeat that incident. Owner,
  2026-11-27: "make sure everything will be deployed on the both site from now"; confirmed
  again 2026-11-28 after the Version 2.72 incident: "my complete code will be host on
  cloudflare from today onwards."
- **Version 2.74** (branch `v2.24-glass-everywhere`, no DB change): the liquid-glass
  look (Version 2.70's preview) rolled out to every card/panel surface in the app, not
  just the three preview spots — the shared `Card` primitive (`src/components/ui/card.tsx`)
  and `Tile` (`src/components/dashboard/parts.tsx`) now use `glass` instead of
  `bg-surface`, which cascades to every screen built on them, plus ~45 standalone
  containers converted the same way (project/tool cards, every admin/analytics/guide/
  reports/routine/tools/trackers page shell, the chat panel, SOPs/Trainings/Notes/Docs
  views, the task list's empty state, and more). Left as plain `bg-surface` on purpose:
  table wrappers, form inputs/selects, tab/toggle states, chips/badges, plain icon
  buttons, chat message bubbles, dense list wrappers — places where translucency would
  hurt legibility or fight an existing border/background rule. Owner: "use the liqued
  glass which you have use in assign task evrry where and make it look profisonal and
  light theam" → "yes go ahead."
- **Version 2.75** (branch `glass-more-visible`, no DB change): the glass look wasn't
  showing up where the owner expected it — "I'm not able to see change of
  liquid-glass" on ordinary pages, only on the Assign task pop-up, which has a dark
  dimmed backdrop behind it that the translucency shows through clearly. On a plain
  near-white page a translucent card over an almost-identical-coloured background
  barely reads as different no matter how transparent it gets, so more transparency
  wasn't the fix — giving the material its own identity was. `--glass-bg`
  (`src/app/globals.css`) now carries a faint cool tint of `--focus` (8% light / 10%
  dark) instead of plain grey derived from `--surface`; new `--glass-edge-top`/
  `--glass-edge-bottom` tokens draw a crisp bright top edge and a soft dark bottom
  edge as stacked backgrounds inside the glass utility's existing sheen pseudo-element
  (deliberately not a `box-shadow`, which would silently fight a plain Tailwind
  `shadow-*` class already on the same elements). Verified against the real compiled
  CSS (not a guess): built the app, loaded the actual output stylesheet into a
  side-by-side comparison page (glass card vs. plain card, same background, nothing
  colourful behind either) and confirmed it reads clearly in both light and dark mode
  before shipping. Owner confirmed "yes" to making it more visible everywhere, even on
  plain pages.
- **Version 2.76** (branch `fix-manager-done-main-tasks-only`, no DB change): the
  Manager's "All teams" table "Done" column (Version 2.67/2.68) counted every task
  ever marked done per team, sub tasks included — for a team that works entirely
  through Projects (AI Automation), that meant counting every granular sub task
  (`tasks.project_task_id` set) alongside real project-level work, making its number
  (205) wildly out of proportion with every other team's (0-3). `doneTotalsByTeam()`
  (`src/server/home-dashboard-summary.ts`) now counts ordinary tasks (excluding sub
  tasks) plus a project's own main tasks (`project_tasks.status = 'done'`, joined to
  `projects.team_id`) — never a sub task. Owner, 2026-11-28, from a screenshot of the
  table: "in this done show total project of ai automation team only main task not
  sub task and like that."
- **Version 2.77** (branch `sops-trainings-ai-automation-only`, migration 6500): SOPs now
  work exactly like Trainings already did — only the AI & Automation team (app setting
  "tools_team": members and HOD) and the Super Admin may add, edit, archive or attach a
  PDF to an SOP, company-wide SOPs included; `canEditSop()` (`src/lib/sops.ts`) dropped
  the 2026-11-26 "anyone on the team" and "HR Admin/Admin/Founder" allowances and now
  takes the AI team's id, same shape as `canEditTraining()`; every write in
  `src/server/sops.ts` reads it the same way `trainings.ts` does. `can_edit_sop_for()`
  (used only for the SOP visibility-floor read bypass) mirrors this in the database.
  Trainings needed no code change — `canEditTraining()` already matched. Also renamed
  the **AI Automation** team to **AI & Automation** everywhere (`teams.name`, a plain
  data update, not a migration — the `tools_team` app setting still points at the same
  row, and its slug `ai-automation` is unchanged) plus every hardcoded mention of the
  old name in `messages/en.json`. Owner, 2026-11-28: "the AI automation team uploads
  the training and the SOPs. Only the AI automation team can edit it and remove it and
  delete it... and change name froom ai automation to ai & automation."
- **Version 2.78** (branch `sops-trainings-flexible-sections-purge`, migrations
  6600-6800): three more changes from the same 2026-11-28 message. (1) The
  liquid-glass cursor-follow glow (Version 2.70) is gone — `GlassCursor`
  (`src/components/glass-cursor.tsx`) deleted, `--glass-glow` and the `.glass`
  utility's `::after` pseudo-element removed; the tint/sheen/edge look is
  unaffected. Owner: "remove the cursor's motion animation." (2) An archived SOP
  or Training can now be "Delete forever"-d by the AI & Automation team, not just
  the Super Admin — `canPurge()` (`src/server/purge.ts`) takes a `kind` and the AI
  team's id now (every other call site unchanged, still Super-Admin-only); new
  `purge_sop`/`purge_training` database functions (migration 6800) mirror the
  existing purge_note/purge_project pattern exactly (refuse anything not
  archived, return stored files to remove from storage). Owner: "the training and
  SOPs can be deleted by the AI automation team if once it is in archived, so
  they can be deleted." (3) **No more fixed template.** An SOP's `body` and a
  Training's problem/needs/steps/mistakes/done_when columns are replaced by one
  free, ordered list the AI & Automation team fully controls — add, remove,
  reorder, an optional heading on each (a Training's cards keep their picture
  too). `sops.sections` (migration 6600) and a `heading` field added to
  `trainings.steps`' existing cards (migration 6700) are the new shape;
  `sopSectionSchema`/`readSopSections` (`src/lib/sops.ts`) mirror
  `trainingStepSchema`/`readSteps` (`src/lib/trainings.ts`) exactly. Existing
  SOPs' body text and every Training's old fixed fields were folded into
  sections automatically, in the same order they used to show, so nothing
  written before this was lost — the old columns are kept, untouched, for
  history. Nothing changed for an Employee/HOD/Manager: they still only read
  SOPs and complete Trainings. Owner: "don't keep a fixed rigid structure... let
  the structure be defined by the AI automation team... because many times the
  structure change for the SOP as well as for the training things."
- **Version 2.79** (branch `trainings-sections-wording`, no DB change): a
  follow-up — Version 2.78 made a Training's content fully flexible, but the
  wording around it still said "Steps to follow" (the editor's own legend and
  the read view's heading), which read as a fixed step-by-step procedure even
  though every card inside already took any heading. Renamed throughout
  `messages/en.json` to the neutral "Sections" (`stepN` → "Section {n}",
  `addStep`/`removeStep` → "Add/Remove section", etc. — only the English
  text changed, no key names, so the diff is small), and the hint now spells
  out that a training can be e.g. "What it is" / "Who it's for" / "How to get
  it" / "Possibilities" as four of its own sections. **Name** (shown in every
  list, search result and alert) and **Department** (decides who may even see
  it) stay their own fields on purpose — the owner confirmed keeping Name
  separate rather than deriving it from the first section, after I asked
  which they wanted, since the two options genuinely differ in how fixed the
  one remaining field feels. SOPs already used "Sections" wording and needed
  no change. Owner, 2026-11-28, after creating the first training this way:
  "don't keep it like a rigid thing... the sections can be edited, header,
  section, and all the things can be changed."
- **Version 2.80** (branch `trainings-nested-sections`, migration 6900): a
  section is now a _group of boxes_, not one box — owner: "there should be
  like another box, title, subtitle, description... if I want to add a
  double title... I should have that option. This will be of one section...
  now in section one there is only one box. I'm not able to add the second
  box." Both SOPs and Trainings gained a second level: `sopGroupSchema`/
  `trainingSectionSchema` (one group = 1-50 boxes) wrap the existing
  `sopSectionSchema`/`trainingStepSchema` (one box = heading + text, a
  Training's also a picture); `sops.sections` and `trainings.steps` go from
  a flat JSON array to an array of arrays (migration 6900 wraps any existing
  flat content as one group, guarded so it only runs once — no check
  constraint cares about nesting depth, so this is a data-only migration).
  Both editors gained a second add/remove/move level (box, inside its
  group) alongside the existing section-level one; the picture API route
  moved to `/api/trainings/[id]/steps/[n]/[m]` (section index, box index).
  Read views show each group with a dashed divider between groups. Nothing
  changed for who may edit (AI & Automation team + Super Admin) or who may
  only read.
- **Version 2.81** (branch `watermark-glass-chat-header`, no DB change): three more
  changes, owner 2026-11-30. (1) The Malkansview logo now sits very faintly behind
  **every** page, not just the chat panel — `body::before` in `globals.css`, using a
  new `public/malkansview-watermark.png` (the owner's own file, its white backing
  removed with `sharp` so no blend-mode tricks were needed; the existing
  `logo-watermark.png` stays as it was, chat-only). Owner: "use it in the background
  of this application everywhere... properly resize it as per the application."
  (2) The `.glass` utility's edge highlight now uses one combined `box-shadow`
  (`!important`, two inset hairlines + a new `--glass-outer-shadow` token) instead of
  background-gradient layers, matching the technique in a reference HTML file the
  owner shared (`Credit-Card-Ledger.html`'s own "LIQUID GLASS" section) — only the
  _technique_ was borrowed, every colour still comes from this file's own `--glass-*`
  tokens, never the reference's teal palette, per the owner's explicit "don't take
  any color from there." Owner: "refer the styling, UI, how the things are being done
  in this HTML file... don't take any color from there." (3) Messages: the open
  chat's header name container is `flex-1` now (was relying on default flex sizing),
  and `MessagesShell`'s grid gives the open-chat column a `minmax(360px, 1fr)` floor
  instead of a bare `1fr`, so dragging the chat-list divider wider can no longer
  squeeze a contact's full name down to where it keeps truncating differently each
  time. Owner: "the name section should be fixed with the proper tab open, so full
  name will be shown every time instead of moving here and there."
- **Version 2.82** (branch `tasks-projects-tab-simple-roles`, no DB change): the
  List/Board/Calendar switch (`ListCalendarSwitch`, Version 2.48/2.62) dropped
  Table/History/Projects for the Employee, HOD and Manager as a simplification —
  Projects shouldn't have been swept up in that: a team that actually runs its work
  through Projects (the AI & Automation team especially) has no way to reach its own
  projects without it. `showProjects` is now just `canSeeProjects(me)` (Version 1.4's
  original "everyone has Projects" rule), independent of the `simple` flag that still
  hides Table/History; `/tasks/projects` itself was never role-gated (only
  `canSeeProject`, per department), so this was purely a missing link, not a missing
  permission. Nothing needed fixing in the project counts themselves — the loader
  (`loadTeamProjects`) already filters `archived_at is null`, so an archived project
  was never counted or listed. Owner, from a screenshot of the switch missing
  Projects: "add here one option of project... as i saw now 172 projects for ai
  automation team its not there na."
- **Version 2.83** (branch `fix-manager-done-project-only`, no DB change): the Version
  2.82 "172" turned out to be the Manager's own Home dashboard "All teams" table
  "Done" column (Version 2.76/2.68), not a project count at all — and the owner then
  asked for that column itself to change: `doneTotalsByTeam()`
  (`src/server/home-dashboard-summary.ts`) now counts only `project_tasks.status =
'done'` per team, no longer adding in every plain (non-project) task marked done —
  for AI & Automation that 172 was 163 plain tasks plus 9 real project completions, and
  only the 9 is what the owner wants shown. A team with no projects done at all now
  simply shows 0. Owner, 2026-11-30, after I confirmed the exact 163 + 9 split: "it
  should [be] 9 project done not 163 ordinary done so fix that if n[o]t[hi]ng is done
  then mention like that simple[,] dont mention ordinary."
- **Version 2.84** (branch `fix-project-status-dropdown-overlap`, no DB change): fixed a
  real bug on `/tasks/projects` — from a screenshot showing a project's status menu
  visibly jumbled together with its own Milestones section, owner: "in this when i
  click on in progress im not able to update the status." The project/task/sub-task
  status dropdown (`StatusTag`, `src/components/projects/status-tag.tsx`) was a
  hand-rolled absolute-positioned menu plus a `fixed inset-0` tap-outside catcher; its
  ancestor is a `glass` card (`backdrop-filter` + `isolation: isolate`), which on some
  browsers makes that card the containing block for fixed/absolute descendants instead
  of the viewport — trapping the menu visually behind the card's own details text,
  Milestones section and task list painted right after it, so taps meant for a status
  option landed on whatever was underneath instead. Rebuilt on `radix-ui`'s
  `DropdownMenu` (already used for Sheet/Dialog elsewhere) portaled straight to
  `<body>`, sidestepping the ancestor's stacking context entirely; this also replaces
  the old manual "open upwards near the bottom of the screen" heuristic with real
  collision-aware positioning. Could not click-test live (no sign-in credentials for
  the real account) — verified by lint/typecheck/259 unit tests and a clean local dev
  boot; owner to confirm live.
- **Version 2.85** (branch `manager-dashboard-project-totals`, no DB change): the
  Manager's "All teams" To do / In progress / Done / Overdue columns (Version 2.67 →
  2.76 → 2.83) were still a patchwork of task counts (To do, In progress), a
  project-main-task count (Done) and a task-level Overdue — not what the owner is
  actually looking at on the Projects tab itself. `projectTotalsByTeam()`
  (`src/server/home-dashboard-summary.ts`) now counts a team's own non-archived
  projects directly, by the project's own `status`: `not_started` → To do, `done` →
  Done, anything else live (in progress/blocked/on hold) → In progress (`cancelled`
  counts toward none of the three); Overdue is a separate, overlapping flag — any live
  project past its own end date. Verified against production: AI & Automation shows
  3 / 5 / 8 / 2 — matching the owner's own count from the Projects tab exactly. Every
  other team currently has no projects at all, so shows 0 across the board; this is
  correct, not a bug — the column is now a true "projects" view, not a "tasks" one.
  Owner, 2026-11-30, pointing at the Projects tab: "there is total 16 projects and
  from that 8 are done and some thing like that so can refer that thing for manger
  level dashboard[:] To do[,] In progress[,] Done[,] Overdue[,] add in this."
- **Version 2.86** (branch `manager-dashboard-total-column`, no DB change): a fifth
  column, **Total** — right after HOD, before the To do/In progress/Done/Overdue
  breakdown — the team's own project total (todo + in progress + done + cancelled,
  archived excluded, same source as Version 2.85). For AI & Automation this shows 16,
  matching the owner's own count exactly. Owner, 2026-11-30, straight after Version
  2.85 shipped: "add one more column of total."
- **Version 2.87** (branch `dashboard-project-popups-and-centering`, no DB change):
  every number in the Manager's All teams Total/To do/In progress/Done/Overdue columns
  (Version 2.85/2.86) is now a button, for every team — tapping it opens a small,
  centred pop-up naming the matching projects (name + status tag only, nothing to tap
  further into), same idea as the existing per-employee task count cells on the Tasks
  page (`TaskCountCell`). `projectsByTeam()` (`src/server/home-dashboard-summary.ts`,
  renamed from `projectTotalsByTeam()`) now returns the project list itself per team,
  not just counts, so `teamRows()` derives the five numbers AND the list behind each
  one from one query — they can never drift apart. New `CenterPopup`
  (`src/components/ui/center-popup.tsx`, radix `Dialog`, centred on screen rather than
  bottom-anchored like `Sheet`) replaces `Sheet` for this one "what's inside this
  number" pattern specifically — both the new `ProjectCountCell`
  (`src/components/dashboard/project-count-cell.tsx`) and the existing `TaskCountCell`
  now use it, so the two screens behave the same way; `Sheet` itself is unchanged
  everywhere else (task editing, Assign task, etc. stay bottom sheets on purpose).
  Also: `ManagerTeamBreakdown`'s one department `<details>` row now opens itself when
  a team is already picked (e.g. arriving via a link from the dashboard) — no
  redundant extra click to expand a department the Manager already chose. Owner,
  2026-11-30, walking through the feature live: "whenever we click on the 16 or on 3
  or 5 8 or 2 or anyone... same formula goes for the every team... the pop-up should
  be show... but not in the detail way... I want the pop-up in the center for
  both... I'm clicking on AI automation team and it's drop down... remove this drop
  down because I have already clicked on AI automation team... now I'm hovering on
  5, then it shows underline and then pop up from the bottom. So it should be like in
  the center. So same goes from the for the outside also."
- **Version 2.88** (branch `rename-announcements-ai-team-admin`, no DB change):
  renamed the company's one announcement conversation from "All staff –
  announcements" to **"MV announcements"** (a plain production data update, like the
  "AI Automation" → "AI & Automation" team rename, not a migration) and every
  hardcoded mention of the old name in guide/help copy and code comments.
  `groupPowers()` (`src/lib/permissions.ts`) now takes the AI & Automation team's id
  (the "tools_team" app setting, same one Trainings/SOPs/Tools already read) as a
  third argument and, for `kind === "announcement"` specifically, grants that team —
  alongside the existing leaders (Manager, Admin/Founder, Super Admin, who previously
  had no powers over this one group either) — full WhatsApp-admin-style control:
  rename, description, add/remove members (guests only — the whole company auto-fills
  it, same as a team group) and make/remove other admins. `leave`/`archive` stay off
  for everyone, same as before — nobody may leave the company's one channel and it
  can never disappear from anyone's list. `loadGroup()` (`src/server/groups.ts`) and
  the group info page (`messages/[id]/info/page.tsx`) both now fetch this team id
  alongside the conversation itself. Every other `groupPowers()` call site keeps its
  old two-argument form (the new parameter defaults to `null`, same as no AI team).
  Owner, 2026-11-30: "All staff - announcements for this rename it Mv announcements
  and let ai & automation team has the complete a[cc]ess like wp group to edit the
  group name group descr[i]ption admin and all like that."
- **Version 2.89** (branch `redirect-vercel-to-cloudflare`, no DB change): anyone
  still on the old Vercel address (`taskhub-six-eta.vercel.app`) — a bookmark, an
  installed icon, an old message — is now sent on to the same page on
  `mvconnect.mymoonshot.in` automatically. A `redirects()` rule in `next.config.ts`,
  matched on the request's own `Host` header (`has: [{ type: "host", value:
"taskhub-six-eta.vercel.app" }]`), so it only ever fires for that one domain and
  leaves Cloudflare and local dev untouched; preserves the exact path and query
  string (verified against a real production build: `Host:
taskhub-six-eta.vercel.app` on `/tasks/calendar?team=sales` redirects to
  `https://mvconnect.mymoonshot.in/tasks/calendar?team=sales`; `Host:
connect.mymoonshot.in` is unaffected). Deliberately **temporary** (307), not
  permanent (308) — a permanent redirect gets cached by browsers, sometimes
  indefinitely, which would quietly defeat Vercel's own purpose as a backup (see
  "Cloudflare is primary now" above): if Cloudflare ever goes down, this one rule
  can be switched off and the old link reaches Vercel directly again at once, no
  stale browser caching to wait out — the owner chose this over a permanent redirect
  after I flagged the trade-off. Owner, 2026-12-01: "in starting all the user where
  on this link https://taskhub-six-eta.vercel.app/ now we have shifted to cloudflare
  with domain: mvconnect.mymoonshot.in so i want to redirect all the user here."
- **Version 2.92** (branch `board-default-overdue-column-manager-tweaks`, no DB
  change): a batch of owner requests confirmed over several messages, 2026-12-01/02.
  **Board is the default Tasks view now, List is gone — for every role except the
  Manager** (`tasks/page.tsx`'s `defaultLayout = isManager ? "list" : "board"`;
  `ListCalendarSwitch` only renders the "List" tab, and only points "Board" at
  `?layout=board` explicitly, when `isManager`). The Manager keeps "List" exactly as
  before, since it's their department breakdown screen, not a plain list — "dont
  touch manger level acces" (repeated twice). **Board columns reworked**
  (`src/lib/tasks/views.ts`): "Not started" reads **"To do"** now (`status.not_started`
  in `messages/en.json` — shared with Projects' own status tag, which now also says
  "To do"); "Blocked" is no longer its own column, folded into **"On hold"** (same
  grouping the List view's "Blocked/on hold" show-filter already used) — dropping a
  card there always sets "On hold", no reason asked (that's still asked from the
  task's own "Blocked" button elsewhere); a real **"Overdue"** column exists now (any
  open task past its due date, whichever its own status, takes precedence over its
  normal column — same idea as the List view's own Overdue group) and isn't a drop
  target (`moveAction` returns `null` for it — a task can't be dragged into being
  late). Final order: **To do, In progress, Done, Overdue, On hold**. `boardColumns()`
  takes `today` now; `TaskBoard` takes `today` and `showOwner` props. **Manager-only:**
  the "All teams" chip is gone from the team filter row on `/tasks` (every team's own
  chip stays) — "already all team name his mention there"; the little avatar +
  owner-name on a Manager's own board cards is gone too (`TaskItem`'s existing
  `showOwner` prop, now `false` for the Manager specifically) — my own reading of "the
  image name... no need there," flagged to the owner as a guess, not confirmed
  verbatim. **Projects:** a project card's "#6 PROJECT" eyebrow line is gone, just the
  name now (`projects-view.tsx`); `loadTeamProjects()` (`src/server/projects.ts`)
  orders by `name` instead of `sr_no` — alphabetical by default; `project.srNo` itself
  is untouched (still used elsewhere, e.g. the archive list). Owner, over several
  messages: "make board default and remove list from task page... not started rename
  - to do... blocked remove column and keep only on hold... in this way i want in the
    board page[:] to do in progress done overdue on hold... remove all team option from
    the manger level access... remove the image name from the manger level acces as no
    need there and just keep assign task... remove project mention on that project and
    keep it like just name and make it default arrangement by al[p]abatically order...
    dont touch manger level acces... remove list from all other access level and make
    board default for all... okay go ahead."
- **Version 2.93** (branch `manager-hide-tasks-toolbar`, no DB change): the
  List/Board/Calendar/Projects switcher and the Import link are gone from the
  Manager's `/tasks` toolbar — their "List" is a fixed department breakdown, never
  something to switch away from, so neither serves any purpose there. "Assign a task"
  stays, unchanged. Owner, 2026-12-02, from a screenshot of that toolbar: "can just
  hide this all the button from the manger level acces... only on manger level acces
  there should be no need of this" → "do it, hide it for manager level access."
- **Version 2.94** (branch `remove-table-import-power-roles`, no DB change): "Table"
  is gone from the Tasks switcher for everyone now — it was the last tab still shown
  only to HR Admin, Admin (Founder) and Super Admin (Employee/HOD/Manager already
  lacked it); History stays for those three. The Import link is gone from the toolbar
  for every role too, Employee/HOD included (Manager already lost it in Version 2.93)
  — `/tasks/import` itself still works if opened directly, same as every other
  "removed from the menu, not deleted" screen in this app. Guide text updated to
  match: the view-switcher step no longer lists List/Table, and the old "Tasks →
  Import" tip under "Add a task" is gone. Owner, 2026-12-02, from a screenshot of HR
  Admin/Admin/Super Admin's own toolbar: "remove table and import and make all other
  fix for employe and hod... now dont touch manger level acces un till i say" —
  confirmed scope on asking: HR Admin, Admin (Founder) and Super Admin lose Table and
  Import too, Manager untouched.
- **Version 2.95** (branch `fix-e2e-not-started-to-do`, no DB change): PR #165/166/167
  all merged with a genuinely failing CI "Checks" run (`npm run test:e2e`) — missed
  because only `lint`/`typecheck`/unit tests/a plain build were run locally before
  each merge, never `test:e2e` itself, so three PRs in a row shipped to production
  with `main`'s own CI red. Root cause: Version 2.92's "Not started" → "To do" rename
  broke `e2e/smoke.spec.ts`'s two `/dev/ui` design-preview assertions, which still
  expected the literal old word on the Stamp demo. Both updated to `"To do"`; verified
  `npm run test:e2e` passes (20/20) before pushing this fix, and confirmed via a real
  GitHub Actions run on the PR itself (`gh run watch`), not just locally. **Lesson,
  now a standing rule: `npm run check` does not cover `test:e2e` — run it too, and
  confirm the real GitHub Actions "Checks" run is green (not just local commands),
  before calling any PR verified.**
- **Version 2.96** (branch `fix-cloudflare-cross-request-identity-leak`, no DB
  change): a real cross-request identity leak on Cloudflare Workers, found live by
  the owner — a Super Admin switched to view/act as Manish Tiwari (a genuine
  Employee-level HOD, confirmed by a direct production query) still saw the real
  Manager's own Tasks toolbar (List + Import both showing), right after testing as
  the real Manager, and still present after a hard refresh. `lookupCurrentEmployee()`
  (`src/lib/session.ts`) was wrapped in React's `cache()`, meant only to memoize the
  lookup for the ~77 call sites within one request. `createSessionClient()` beneath
  it is correctly scoped (reads Next's own `cookies()`, which Next.js itself
  guarantees is request-correct) — but on a Cloudflare Workers isolate, which can be
  mid-flight on more than one request at once, `cache()`'s own memoization isn't
  reliably scoped to just the one request: a result computed for one person's
  request could get reused for a completely different person's on the same warm
  isolate. Same underlying Workers-vs-Node concurrency gap as the Version 2.71
  incident ("This promise was created by a request that has since ended") — that fix
  addressed the crash it caused there; this is a second, separate symptom leaking
  stale _data_ instead, and far more serious, since this one function decides every
  person's access level everywhere in the app. Fix: removed the `cache()` wrapper —
  `lookupCurrentEmployee()` is now a plain function, always freshly computed, at the
  cost of a handful of extra Supabase reads per request. Verified lint/typecheck/unit
  tests (263/263)/e2e tests (20/20, actually run this time)/a full production build,
  all clean. Owner, 2026-12-02, after confirming a hard refresh didn't fix it: "did a
  hard refresh, still showing."
- **Version 2.97** (branch `group-make-admin-every-kind`, no DB change): "Make admin"
  (`groupPowers()` in `src/lib/permissions.ts`) now works in every kind of group, no
  exceptions — team groups (one per department) and "All HODs" were the only two
  kinds that never let anyone, not even a leader or the Super Admin, promote a member
  to admin there (only custom groups and the announcement group supported it). Both
  now reuse the exact same eligibility they already had for managing members in that
  group (leader, or for a team group, that team's own HOD) — no new permission
  concept, just extending one that already existed in the same function to two kinds
  that had been left out of it. Owner, 2026-12-02: "im not able to make admin other
  people" in some groups → asked to confirm scope → "this will be default in every
  group and they can give access to any user to be admin its working but still in
  few group its not working so check the issue."
- **Version 2.98** (branch `super-admin-rename-locked-groups`, no DB change): a
  follow-up to Version 2.97, same thread — `groupPowers()` now also returns
  `rename: true` for a team group or "All HODs" when the actor is specifically
  `SUPER_ADMIN`; Manager and Admin (Founder) still can't rename either, confirmed
  on asking ("Super Admin only"). Archiving those two kinds is untouched — still
  nobody, per the existing golden rule — since this was only about the name.
  Being an admin-by-default member of every group (so the Super Admin could
  already reach this screen for a team group/All HODs at all) already existed
  via `sync_super_admin_groups` (Version 2.10); nothing needed changing there.
  Owner, 2026-12-02: "superadmin has complete acces to edit the group name and
  by default group in every group."
- **Version 2.99** (branch `super-admin-rename-team`, no DB change): a team itself
  (e.g. "Sales", "Content" — `teams.name`) previously had no in-app way to rename at
  all, only ever changed as a plain production data update. `canRenameTeams()`
  (`src/lib/permissions.ts`) — Super Admin only, same pattern as the chat-group
  rename above — and `renameTeam()` (new `src/server/teams.ts`, zod-validated,
  service-role write) back a small pencil icon on each team's card header in
  Admin → Members (`people-manager.tsx`), Super Admin only, that turns the heading
  into an inline rename field (Check/X to save or cancel — same pattern already
  used for renaming a Notes folder). Owner, 2026-12-02, right after the chat-group
  rename above: "let the super admin as the access to rename team name."
- **Version 2.100** (branch `fix-admin-members-extra-team`, no DB change): fixed a real
  bug found right after Version 2.99 shipped — Admin → Members' team cards
  (`people-manager.tsx`) only ever listed people whose **main** team matched; someone
  added to a team only as an extra team (`employee_teams`) never showed up under that
  team's card, even though the assignment itself saved correctly. This was the only
  place in the codebase grouping people by team without also checking
  `extraTeamIds` — every other team listing (Me → People directory, task assignment,
  trainings, trackers, the Manager's department breakdown) already does. Now matches
  that same pattern: a person with an extra team shows under both their main team's
  card and that extra team's card. Owner, 2026-12-02: "if any one is added to the
  exter team then its not showing."
- **Version 2.101** (branch `board-project-tasks-and-range-filter`, no DB change):
  Employee/HOD's Board now also shows their own project tasks (`project_tasks`),
  alongside regular tasks in the same To do/In progress/Done/Overdue/On hold columns
  — `loadMyProjectTasks()` (`src/server/projects.ts`), unlike the Calendar's own
  `loadProjectTasksOf`, keeps undated items too. A project task's card
  (`ProjectTaskCard`) is read-only here — tagged with its project's name, it links to
  the Projects tab instead of dragging, since its status already has a proper editor
  there (`StatusTag`, fixed in Version 2.84); `TaskBoard` takes an optional
  `projectTasks` prop and buckets them with the new `boardProjectColumns`. Once marked
  done, a project task follows the same 7-day grace period as a regular task
  (`boardProjectTasks`, reading `updated_at` as its done date, since `project_tasks`
  has no `doneAt` column) before it drops off the board. A new "When" dropdown
  (`BoardRangeSelect`) — Any time / Due today / Due this week / Due this month
  (`inBoardRange`) — narrows both lists by due date; "today" is exact, "week"/"month"
  have no lower bound so anything overdue still matches. Both the project tasks and
  the range filter are Board-only and Employee/HOD only, and only in the "For me"
  view (a project task we load is always the viewer's own, so it would make no sense
  under Given/My team/All) with no team/label filter active. Owner, 2026-12-02: "for
  all emoplyes and hod board i want there general task and project task also on
  board so i can have track of what im doing and like that and once it go done then
  hide it and addd filter drop down for today, week and monthly like that" —
  confirmed via one clarifying question that "done" should hide after a grace period
  (same as regular tasks), not immediately.
- **Version 2.102** (branch `notification-prompt-banner`, no DB change): phone/desktop
  alerts are asked for right after sign-in now, on every page, not only if someone
  finds "Turn on alerts" buried in Me → settings — the same moment WhatsApp and other
  notification apps ask. New `NotificationPrompt` (mounted in `(app)/layout.tsx`,
  skipped while a Super Admin is only switched to view/act as someone) shows a slim
  banner when alerts are off: a "Turn on alerts" button, or — on iPhone, where Apple
  requires the app on the Home Screen before push works at all — a message plus a
  link to Me's own install steps. Dismissing it ("Not now") snoozes it for a week in
  `localStorage`, not forever, so it comes back; it never shows once alerts are on,
  already blocked, or the server has no alert keys. The Me screen's own "Phone
  alerts" card (unchanged for anyone who prefers it) and this banner now share one
  hook, `usePhoneAlerts()` (`src/lib/use-phone-alerts.ts`) — the same
  check/turn-on/turn-off/install logic that used to live only in `PhoneAlerts`.
  In-app pop-up alerts (`AlertsProvider`, a `sonner` toast on every new notification
  row) were already on by default for everyone, with nothing to opt into — that part
  of the owner's ask needed no change. Owner, 2026-12-02: "i want notification the
  way i get wp and other notification app as because this web app is live on
  desktop and mobile application also."
- **Version 2.103** (branch `chat-multiselect-links-polls`, migrations 7000-7100):
  three of the four WhatsApp-style chat features the owner picked from a menu of
  candidates — the fourth, per-person "seen by" in a group, already existed
  (`MessageInfoSheet` + the `readAt` map already loaded for every member). **Multi-
  select:** "Select" on a message's `MessageMoreMenu` turns the chat into pick-many
  mode (`chat-view.tsx`'s `selectMode`/`selected`); the header becomes a toolbar
  (count + Forward/Star/Delete), each looping the existing single-message actions —
  no new server logic. **Link previews:** `link_previews` (migration 7000, RLS
  enabled with no policies — service-role/server-only, relying on this project's
  default-deny-unless-granted privilege pattern) caches a 7-day-old fetch per URL;
  `loadLinkPreview()` (`src/server/link-preview.ts`) is an SSRF-guarded server-side
  fetch (rejects localhost/private IP ranges, 5s timeout, 300KB cap, requires
  `text/html`) that pulls OpenGraph/meta tags; `LinkPreviewCard` renders under any
  text message whose body contains a URL, and renders nothing if the fetch found no
  title/description/image. **Polls:** a new message kind (`messages.kind` gains
  `'poll'`) backed by `polls`/`poll_options`/`poll_votes` (migration 7100, RLS scoped
  to conversation membership via `is_conversation_member_for`; `poll_votes` uses the
  same `removed_at` soft-delete toggle as reactions/stars, never a real DELETE,
  per golden rule 3); a new poll icon next to the attach button opens
  `CreatePollSheet` (question + 2-10 options + "allow more than one answer");
  `PollMessage` shows live percentages, with the voter's own tap applied optimistically
  (protected by the existing `myChanges`/`MY_CHANGE_WINS_MS` guard) and every other
  viewer's vote arriving via a `poll_votes` realtime subscription that just resets the
  chat's existing poll interval, no bespoke reconciliation. `src/server/polls.ts`
  (`createPoll`/`votePoll`) checks membership and (for the announcement group)
  `mayPostAnnouncement`, same as an ordinary message.
- **Version 2.104** (branch `ci-build-safety-guards`, no DB change): the first PR of the
  owner's "Consolidated 15-PR Implementation Master Plan" (CI & build safety-net guards,
  PR-02 / AP-016, AP-020, AP-024, AP-030, AP-039) — closes gaps the production-audit pass
  found. `npm run check:full` (= `check` + `check:column-grants` + `test:e2e`) is now the
  real pre-push command; `check` alone is exactly what let the Version 2.95 incident
  happen (3 PRs merged with CI red). A new `scripts/check-column-grants.mts`
  (`npm run check:column-grants`, wired into `.github/workflows/checks.yml`) reads every
  migration and fails if a column added to `employees`/`tool_accounts` since the
  2026-10-30 "4000" migration has no matching `grant select (...) to authenticated`
  anywhere, unless marked `-- no-authenticated-grant: <column>` — the exact rule that
  already broke sign-in once (Version 2.36.2) when missed by hand; verified against the
  real migration history (passes clean) and against a deliberately-broken test migration
  (fails loudly, as intended). `scripts/build-cloudflare.mts` gained two build-time
  guards: it now refuses to run if `src/proxy.ts.cloudflare-disabled` already exists (a
  sign a previous run was killed before restoring `src/proxy.ts`, left ambiguous rather
  than silently built-around or clobbered), and refuses to build if
  `NEXT_PUBLIC_SUPABASE_URL` is unset (the exact silent-failure class behind the Version
  2.72 incident, now caught at build time instead of in a user's crash report).
  `eslint.config.mjs` now ignores a leading-underscore parameter in
  `@typescript-eslint/no-unused-vars` (`argsIgnorePattern: "^_"`), closing the 3 existing
  warnings in `src/lib/automations.ts`/`chat-files.ts` without changing either function's
  signature (both were already prefixed with `_` to signal "deliberately unused," just
  not recognized by lint until now). None of this changes any application behavior,
  screen, or employee workflow — every change here is a build-time/CI-time check.
- **Version 2.105** (branch `fix-build-cloudflare-env`, no DB change): a regression in
  Version 2.104 found the same day, before it could bite — the new
  `NEXT_PUBLIC_SUPABASE_URL` build-time guard in `scripts/build-cloudflare.mts` checked
  `process.env` in the wrapping script's own process, but that script runs as plain
  `node scripts/build-cloudflare.mts`, so only the child `next build` process (which
  Next.js loads `.env.local` into internally) ever saw the variable — the parent
  script's own `process.env` never had it, so the new guard fired unconditionally even
  with a correct `.env.local` present. Fixed the same way every other env-dependent
  script in this project already does: `--env-file-if-exists=.env.local` added to
  `build:cloudflare`. CI doesn't run `build:cloudflare` at all, so this was only
  caught by actually running a real Cloudflare build locally — not by lint/typecheck/
  unit/e2e alone.
- **Version 2.106** (branch `fix-switch-view-chat-identity`, migration 7200): a second,
  Approval-ID-driven pass from the owner's "Consolidated 15-PR Implementation Master
  Plan" (PR-09: AP-007, AP-011). **AP-007** — `loadMessagesPage()` resolved "who is
  asking" from the raw Supabase auth session instead of the impersonation-aware
  `current_employee_id()` every other query uses, so during Super Admin Switch View it
  showed the Super Admin's own "Delete chat" state and own identity for poll-vote
  highlighting, not the person being viewed. New database function
  `my_conversation_membership(conversation_id)` resolves via `current_employee_id()`
  server-side in the same single round trip the old query used — the open chat's
  once-a-second polling budget is unchanged. **AP-011** — Cloudflare session-refresh
  gap investigated and documented in `src/lib/supabase/server.ts` as a likely
  refresh-but-not-persisted inefficiency rather than an actual sign-in failure, not
  independently reproduced. **Addendum:** audited the app's other 5
  `React.cache()`-wrapped loaders for the same risk class as the proven Version 2.96
  Cloudflare identity leak (zero-argument, person-specific, relying on `cache()`'s
  request-scoping alone) — `loadDirectory`, `loadUnreadCount`, `loadBellCount`,
  `loadVisibleTasks` had the same shape and are fixed the same way; `loadLabels` (same
  shape, but nothing person-specific to leak) and `loadMyRoutine` (takes the
  employee's own id as an explicit argument, so `cache()` can't cross-assign it) were
  reviewed and left as-is. 1,620+ concurrent synthetic requests against a real
  Cloudflare Workers build (local, then a remote edge preview) reproduced no leak
  either way — most likely because `wrangler dev` doesn't model production's real
  isolate reuse; the fix shipped anyway on the strength of the already-proven Version
  2.96 incident plus identical code shape.
- **Version 2.107** (migration 7300): a third pass (PR-05: AP-006, AP-021) — two real
  RLS gaps the database never enforced, even though the app's own pages already
  restricted them. **AP-006** — "Tools & Credentials" has been keepers/HR Admin/HODs
  only at the app layer since Version 2.27, but the "See tools"/"See tool accounts"
  policies still had a blanket `status = 'active'` clause with no role check at all,
  so any signed-in Employee could read another department's tool labels, login URLs
  and auth type straight from the database. Fixed by mirroring
  `canSeeToolsList()` (`src/lib/permissions.ts`) exactly in SQL: `is_tools_keeper()` +
  `has_company_view()` + a new `cardinality(lead_team_ids(...)) > 0` clause for "any
  HOD of any department," the one case those two functions didn't already cover; the
  existing "a tool's own creator still sees it" exception is unchanged. **AP-021** —
  `automation_runs`' policy only checked that the referenced automation row exists,
  not the same team-visibility predicate `automations` itself already enforces, so run
  metadata (counts, task/tracker-item ids) was readable company-wide regardless of
  team; fixed by joining through `automations` and re-applying that exact predicate.
  Nobody who was ever supposed to have this access loses it — this only closes access
  a plain Employee was never meant to have and never used through the app's own UI.
- **Version 2.108** (no DB change): a fourth pass (PR-03: AP-001, AP-033). **AP-001** —
  AI Reports was supposed to be gone everywhere, Founder and Super Admin included
  (owner, Version 2.54), but only the menu link and admin-grant screen were ever
  actually removed; Super Admin and the 2 Admin (Founder) accounts passed
  `hasAiByLevel()` unconditionally, so `/reports` still generated real, billed AI
  reports for those 3 accounts. Fixed at both layers: a new `reports/layout.tsx` calls
  `notFound()` unconditionally (same pattern as `/assistant`), and `createAiReport()`
  is gutted to an unconditional refusal (same pattern as `canManageAutomation()`) —
  `aiAllowed()`/`hasAiByLevel()` and the daily-limit machinery themselves are
  untouched, since Smart Create still depends on them; already-saved reports stay
  readable, only making a new one is blocked. **AP-033** — `underDailyLimit()`'s
  fallback for an unrecognized feature name changed from a loose 30/day to fail-closed
  (0/day). Side effect: `src/server/*` is unit-testable now — every file there starts
  with `import "server-only"`, which throws outside Next's bundling split; a small
  `vitest.config.mts` alias (`"server-only"` → a no-op stub) fixed it, unblocking the
  entire `src/server` layer for testing, not just these two files. New
  `src/server/ai.test.ts`/`ai-reports.test.ts` are the first tests ever written
  against that layer.
- **Version 2.109** (branch `fix-images-open-new-tab`, no DB change): tapping a chat
  photo or file already opened `target="_blank"`, but when MV Connect is installed
  (phone Home Screen or desktop), Chromium's default behavior traps that same-origin
  "new tab" navigation into another chromeless app-style window instead of a real
  tabbed browser window — no address bar, no tab strip, indistinguishable from
  "nothing happened" to whoever tapped it. Fixed with one manifest setting,
  `capture_links: "none"` (`src/app/manifest.ts`, cast through
  `as MetadataRoute.Manifest` since Next's own manifest type doesn't list this field
  yet) — confirmed present in the real built `manifest.webmanifest` output. Only
  affects full-page navigations from an in-scope link (chat images/files, PDFs);
  normal in-app navigation (menus, Tasks, Messages) uses client-side routing and is
  unaffected. Owner, 2026-12-03: "in messge when i click on the image it show there
  only i dont the image should get open in new tab."
- **Deployed together, 2026-12-03:** Versions 2.105-2.109 (PRs #178-182) had all been
  merged to `main` by a parallel session working the "Consolidated 15-PR" plan, but
  nobody had pushed their 2 pending migrations (7200, 7300) or deployed since Version
  2.103 — found only when this session went to deploy its own Version 2.109 fix and
  saw `main` had moved. Migration 7200 is a hard dependency of already-merged code
  (`loadMessagesPage()`'s once-a-second poll calls `my_conversation_membership()`), so
  deploying the code without it would have broken live chat polling. Owner approved
  pushing both migrations and deploying everything together; PR-09/PR-05's own
  descriptions asked to confirm Supabase backup/PITR readiness in the dashboard
  first, which this session has no access to check — flagged here, not separately
  re-confirmed before this push.
- **Version 2.110** (branch `fix-images-open-new-tab-v2`, no DB change): Version
  2.109's `capture_links: "none"` fix didn't actually work — the owner reported
  "still its opeaning new tab" after it deployed. That manifest member only governs
  a navigation arriving from _outside_ an installed app's own scope; it was never
  the control for a link tapped from _inside_ the app, which is what Android was
  really doing — keeping an in-scope `target="_blank"` tap inside the standalone
  app's own window instead of opening a real browser tab. Reverted the now-known-
  ineffective field from `src/app/manifest.ts` (and the `as MetadataRoute.Manifest`
  cast it needed). The real fix: `openFileInNewTab()` (new `src/lib/open-file.ts`)
  opens a blank tab synchronously on the tap (so popup blockers allow it), asks a
  new `?resolve=1` JSON mode on `/api/files/[id]` for the file's real signed
  Supabase Storage address, then points that tab straight at it — a genuinely
  different domain, which Android treats as leaving the app and hands to a real
  browser tab. Wired into every "open file" link with this problem: chat
  photos/files (`chat-view.tsx`), a group's Media tab (`media-gallery.tsx`), and
  task attachments (`task-files.tsx`); plain `<img>`/`<audio>` `src` attributes and
  download links were already fine and are untouched. **Could not click-test live on
  a real Android device** (no device access in this session) — verified by
  lint/typecheck/format/278 unit tests/20 e2e tests/a clean production build;
  deployed to both Cloudflare domains and confirmed serving (owner to confirm
  on-device).
- **Version 2.111** (branch `fix-open-file-noopener-null-window`, no DB change):
  Version 2.110 still didn't work — owner: "still not working... its redircting me
  to the new web." Root cause: `openFileInNewTab()` opened its blank tab with
  `window.open("", "_blank", "noopener,noreferrer")` — passing `"noopener"` makes
  browsers hand back `null` for the opened window on purpose (it's what severs the
  reverse opener link), so the code held no handle to ever navigate that tab
  anywhere; it just sat on the browser's own blank new-tab page, exactly matching
  "redirecting me to the new web." Fixed by opening the blank tab _without_
  `"noopener"` (keeping a real handle), then setting `win.opener = null` right
  after navigating it to the resolved file address — the same reverse-tabnabbing
  protection, just applied once the reference is no longer needed instead of up
  front. Verified the same way (lint/typecheck/278 unit tests/20 e2e tests/clean
  build), deployed to both Cloudflare domains, confirmed serving — still not
  click-tested on a real device.
- **Version 2.112** (branch `chat-image-lightbox`, no DB change): after two rounds
  of trying to make Android's installed app open a photo in a real browser tab
  (Version 2.110's `capture_links`, then Version 2.111's `openFileInNewTab` fix),
  the owner asked for something simpler instead: "it should there only pop in on
  the big screen." New `ImageLightbox` (`src/components/ui/image-lightbox.tsx`) —
  a full-screen overlay showing the tapped photo large, right inside the app,
  closing on a backdrop tap, its own close button, or Escape — replaces the
  new-tab link for chat photos (`chat-view.tsx`) and a group's Media tab
  (`media-gallery.tsx`), the two places a photo shows as a tappable thumbnail.
  PDFs/other files are unaffected (still `openFileInNewTab`, now confirmed
  correct) — a "big screen" view doesn't apply to those the same way. Verified by
  lint/typecheck/278 unit tests/20 e2e tests/a clean build; could not click-test
  interactively (no sign-in credentials for a real account in this session).
- **Version 2.113** (branch `whatsapp-delivery-read-receipts`, migration 7500):
  WhatsApp-style delivery ticks — a new double-grey "delivered" state between the
  existing single-grey "sent" and blue "read" ticks, personal and group chats
  alike. `conversation_members.delivered_up_to_at` mirrors `last_read_at` exactly
  (same high-water-mark design, same existing RLS policy already covers it, no new
  table); `my_conversations()` gained `others_delivered_at` the same way it already
  had `others_read_at`. "Delivered" is written only by `markDelivered()`
  (`src/server/messages.ts`) in response to a genuine client-side event — the
  recipient's own authenticated Realtime connection actually receiving the
  message — never presence, a timer, or the row merely existing: the open chat's
  own `messages` INSERT subscription acks it regardless of tab visibility (unlike
  "read", still gated on the chat being the one actually open and visible), and a
  new app-wide listener (`alerts-provider.tsx`, filterless — RLS alone scopes it to
  this employee's own conversations) acks it for a conversation that isn't
  currently open. `messageTickState`/`partitionReceipts`
  (`src/lib/chat-merge.ts`, unit tested) are the one place a message's tick state
  and "Message info"'s per-recipient breakdown are both computed from the same
  `readAt`/`deliveredAt` maps, so the two can't drift apart; "Message info"
  (`MessageInfoSheet`) now also lists who received but hasn't read it yet, and who
  hasn't received it at all. The chat list's own single/double-tick preview
  (`conversation-list.tsx`) gained the same middle state. No profile pictures are
  shown per recipient in Message info — this app has never had individual employee
  photos (only group/conversation photos), so it reuses the existing generic
  avatar, same as everywhere else a person (not a chat) is shown. Verified by
  lint/typecheck/format/313 unit tests (20 new)/column-grants/20 e2e tests/a clean
  production build, a rolled-back trial of the migration against production, and a
  temporary visual check of all five tick states (light + dark + mobile) on
  `/dev/ui`, reverted before committing; could not click-test the real realtime
  flow live (no sign-in credentials for a real account in this session).
- **Version 2.114** (branch `sop-training-multi-attachments`, migration 7600):
  any number of file attachments and resource links on a Training or SOP,
  replacing the old single "Add PDF" / "Add link" slots — owner spec,
  2026-12-04. New bucket `training-sop-files` (own 100 MB hard cap; real limits
  are per-category in app code: documents 25 MB, images 10 MB, audio 50 MB,
  video 100 MB, archives 50 MB — `src/lib/attachments.ts`, shared by both
  modules so the one allowlist/size table can't drift apart) keeps this
  entirely separate from the shared `chat-files` bucket, so nothing about
  chat/task/note uploads changed. Two new join tables, `sop_attachments` /
  `training_attachments` (`kind: 'file' | 'link'`, soft-archived not deleted,
  `position` for ordering) — their one RLS SELECT policy is a plain `exists
(select 1 from sops/trainings …)` subquery, so they inherit the parent's
  own department/visibility-floor read rule automatically, no duplicated
  logic. `src/server/sops.ts` / `trainings.ts` gained
  `prepareSopAttachment`/`attachSopFile`/`addSopLink`/`removeSopAttachment`/
  `reorderSopAttachments` (+ training mirrors) and `clearSopPdf`/
  `clearTrainingPdf` (the old single-PDF slot never had a remove action
  before this). Each mutation hands back the record's fresh attachment list,
  so the editor updates itself without a full reload. New routes
  `/api/sops/[id]/files/[fileId]` and `/api/trainings/[id]/files/[fileId]`
  (mirroring the existing `/api/sops/[id]/pdf` pattern, `?resolve=1` for
  `openFileInNewTab`'s Android fix). `AttachmentsControl`
  (`src/components/editor/attachments-control.tsx`) replaces the old
  single-PDF/link UI entirely for new uploads — drag-and-drop or "Add files"
  (multiple), each uploading immediately with its own progress and a retry
  button, plus "Add link" for any number of resource links, reordering, and
  remove; `AttachmentsReadList` is the matching published view ("Attachments
  & resources" section). A brand new, not-yet-saved record quietly saves a
  draft the moment the first file/link is picked (same title requirement as
  the real Save) to get an id — same idea the old single-PDF flow already
  used at submit time, just moved earlier. Nothing existing was touched:
  `pdf_path`/`pdf_name`/`link` stay exactly as they are and still show
  (`legacyPdfName`/`hasLegacyPdf`/`legacyLink` props) alongside the new
  attachments; only a "Remove" action was added for the legacy PDF, no
  upload path. `purge_sop`/`purge_training` (service-role only) now also
  archive-check and remove `sop_attachments`/`training_attachments`,
  returning their storage paths for "Delete forever" to clean up too —
  `src/server/purge.ts`'s bucket-removal step now splits returned paths by
  the `^(sops|trainings)/[^/]+/files/` pattern so a new-style attachment's
  path (the new bucket) is never sent to the shared `chat-files` bucket's
  `.remove()` call. Verified by lint/typecheck/format/326 unit tests (13
  new: `attachments.test.ts` + `purge.test.ts`)/column-grants/20 e2e
  tests/a clean production build, and a rolled-back trial of the migration
  against production; migration not yet pushed to production (needs the
  owner's go-ahead, same as always) and could not click-test the real
  upload/drag-drop flow live (no sign-in credentials for a real account in
  this session). Left out of this PR, by the owner's own "Download all"
  constraint ("no paid services", and a zip-everything button would need a
  new dependency): a single "Download all" button — every file still
  downloads individually.
- **Version 2.115** (branch `fix-group-removal-visibility`, migration 7700): a
  read-only audit requested by the owner
  (`docs/audit-group-membership-visibility-2026-12-04.md`), reporting "when an
  employee is removed from a group, that group continues appearing in the
  removed employee's conversation list." The audit found `my_conversations()`
  already excludes a removed/left membership on the very next fresh read (its
  join was a hard `left_at is null` cutoff) — the real gaps were that nothing
  ever told the removed person it happened (no notification, no immediate
  signal) and there was no "still shown, but read-only, for a short grace
  period" state at all, unlike every other soft-removal in this app
  (archived/cleared chats, cancelled tasks). Owner: "go and fix in one pr."
  Fixed additively, nothing existing touched: `conversation_members.removed_by`
  (nullable, references `employees`) records who explicitly removed someone —
  set only by `removeGroupMember()` (`src/server/groups.ts`), left null by a
  voluntary `leaveGroup()` and by the silent team-sync drop
  (`sync_employee_conversations()`), so the client can tell "you were removed"
  apart from "you left" or "your team changed." `my_conversations()`'s own
  membership join becomes a 48-hour window instead of a hard cutoff
  (`left_at is null or left_at > now() - interval '48 hours'`) — a removed
  membership keeps showing, greyed out and read-only, until the window passes,
  then drops out of the result set on its own; no scheduled job, the same
  "it just ages out of the query" pattern this project already uses for
  `archived_at`/`cleared_at`. Two new `AlertKind`s'-worth of columns
  (`removed`, `removed_by_someone`) ride the same RPC result, so
  `loadMyConversations()` (`src/server/message-queries.ts`) needed no second
  query. `ConversationList` (`src/components/messages/conversation-list.tsx`)
  renders a removed row as a plain, non-clickable, greyed-out line — no
  unread badge, no pin/mute/archive/delete menu, the last-message preview
  replaced by "You were removed from this group" or the quieter "You're no
  longer in this group" (left/team-sync) — and never links into the chat
  itself, since messages stay instantly cut off (`is_conversation_member_for()`
  and every RLS policy that depends on it are deliberately untouched — still a
  hard `left_at is null`, no window, exactly as before this PR; extending
  historical message access into the 48h window was explicitly left for a
  separate, later decision). A new `removed_from_group` alert
  (`src/lib/notifications.ts`'s `ALERT_KINDS`, `messages/en.json`) tells the
  removed person directly, linking to `/messages` in general rather than the
  specific chat for the same reason. Verified by lint/typecheck/format/326 unit
  tests/column-grants/20 e2e tests, and a rolled-back trial of the migration
  against production (clean — no errors). Owner approved pushing migration
  7700 ("Yes, push it"); pushed and confirmed live via direct SQL (this PR's
  own merge commit didn't pick up the follow-up doc commit that said so —
  corrected here, see Version 2.116). Built on a fresh branch off `main`
  rather than continuing on `sop-training-multi-attachments`, since this fix
  is unrelated to that PR's own work.
- **Version 2.116** (branch `fix-group-removal-regressions`, migration 7800):
  two real regressions from Version 2.115, found live by the owner within
  minutes of that PR merging. (1) **"0 people" shown for a 12-member group.**
  Migration 7700 added `conversation_members.removed_by uuid references
employees(id)` — a SECOND foreign key from `conversation_members` to
  `employees` (alongside the existing `employee_id` one). PostgREST can no
  longer tell which relationship an unqualified `employees!inner(...)` embed
  means; confirmed directly against production that the old query now
  returns `PGRST201 "Could not embed because more than one relationship was
found"` instead of data. Neither call site that embeds it —
  `loadConversation()` (`src/server/message-queries.ts`, the open chat's own
  header "X members" line) nor `leaveGroup()`'s "who becomes the next admin"
  query (`src/server/groups.ts`) — checked its query's `error`, so the
  failure was silently swallowed via `?? []` and read as "zero members" /
  "nobody else here" instead of surfacing. Fixed by naming the exact FK in
  both embeds (`employees!conversation_members_employee_id_fkey!inner(...)`),
  the same disambiguation style `src/server/tasks.ts` already uses for
  `tasks.owner_id` — confirmed fixed against production with a throwaway
  read-only script before and after. `leaveGroup()` also now logs (not fails)
  if that query ever errors again. (2) **A removed/left person opening the
  chat they were just in saw a bare "This page could not be found," not an
  explanation.** `is_conversation_member_for()` is deliberately still a hard,
  instant `left_at is null` cutoff (Version 2.115's own choice, unchanged
  here — message access must stay cut off immediately); its own page had only
  `notFound()` for "I'm not an active member anymore," no way to tell "I used
  to be" apart from "I never was." New RLS policy `"See my own membership
row"` on `conversation_members` (`employee_id = current_employee_id()`,
  additive — Postgres ORs permissive policies, so this only ever adds seeing
  _my own_ row, never anyone else's) backs a new `wasEverMember()`
  (`src/server/message-queries.ts`); both `/messages/[id]/page.tsx` and its
  `info/page.tsx` now `redirect("/messages")` instead of `notFound()` when
  that's true — sent back to the chat list, where the row still shows,
  greyed out, for the 48h window Version 2.115 already built. Verified by
  lint/typecheck/format/326 unit tests/column-grants/20 e2e tests, and a
  rolled-back trial of migration 7800 against production (clean — no
  errors); migration not yet pushed to production, needs the owner's
  explicit go-ahead. Owner, 2026-12-04, from two screenshots taken minutes
  after Version 2.115 shipped: "if any one is remove from that group then
  this msg is showing never show this msg and check the second photo also
  in that group 12 member are there why 0 people."
- **Version 2.90** (branch `cloudflare-paid-lighter-polling`, no DB change): Cloudflare
  "error code: 1102" (CPU limit) was failing ~60% of requests on every route, even a 404
  and `/manifest.webmanifest` — Next.js's own start-up cost on a fresh Worker isolate
  is over the Free plan's 10 ms, so no page-level trim could fix it. Owner, 2026-12-01:
  moving to **Workers Paid** ($5/month: 10M requests + 30M CPU-ms included).
  `wrangler.jsonc` now sets `limits.cpu_ms: 30000` (refused on the Free plan — upgrade
  first) and `observability` (10% sampled logs in the dashboard). Lighter background
  traffic, same freshness: the open chat's 1 s check (`CHAT_POLL_MS`, 6 DB reads each)
  now runs only while its Realtime channel is down; 10 s while it is up
  (`CHAT_POLL_LIVE_MS`), 30 s after 5 minutes without a tap/key/scroll
  (`CHAT_POLL_IDLE_MS`, `isUserIdle()` in `src/lib/user-activity.ts`), and once at once
  on reconnect. `PollRefresh` keeps 15 s / 45 s while someone is using the screen, 5 min
  when unattended, and catches up on the first tap. Cloudflare builds now get a real
  `NEXT_PUBLIC_BUILD_ID` (`CF_BUILD_ID` set in `scripts/build-cloudflare.mts`) — before,
  every Cloudflare build was "dev", so "New version – tap to update" never appeared there.
  File uploads/downloads were already direct browser ↔ Supabase Storage (signed URLs),
  so they cost the Worker almost nothing.
- **Version 2.91** (same branch, no DB change): a whole-codebase audit, 2026-12-01.
  **CPU/requests:** menu links are `prefetch={false}` (`bottom-nav.tsx`) — every
  `router.refresh()`/`revalidatePath` invalidates Next's prefetch cache and re-prefetched
  every visible menu page as a full render (1 refresh → up to 15 Worker renders);
  `LiveRefresh` skips reloads while idle (5 min, marks stale) and checks the version at
  most every 10 min, never hidden; `(app)/layout.tsx` leaves `SERVER_ONLY_MESSAGES`
  (`src/lib/client-messages.ts`, guarded by its test) out of the client messages (−25 KB
  per render); `markRead` writes only when a message is newer than `last_read_at`;
  `loadProjects` reads only this team's sub tasks (was the whole company) and groups
  them in a Map; `makeNextMeetings` skips series that already have a successor;
  `unreadCounts` (notify.ts) uses head counts instead of downloading every unread row.
  **Bugs fixed:** Super Admin switched to someone could change their own password from
  the other person's Me screen (`changeMyPassword` refuses, link hidden) and moved their
  phone's alerts to that person (`saveDeviceAction` no-op while switched);
  `acceptRequest`/`declineRequest` claim the request while pending (double tap made two
  tasks); routine history/export read ticks with `fetchAll` (was cut at 1,000 → ticks
  shown as missed); `tool_access` paged (a `.limit(3000)` silently got 1,000); docs keep
  the `baseVersion` the edit started from (a refresh let a save overwrite someone
  else's edit); `(app)/error.tsx` + `global-error.tsx` ("Try again" instead of a blank
  app); leaving a chat mid voice-note stops the mic; note autosave keeps failed saves
  dirty; task panel and "Load earlier" no longer hang on a network error;
  `assignableTeamsAction` requires sign-in; projects export dates are India dates.
  **Found, not fixed (need a decision or a DB change):** `loadMessagesPage` reads
  `cleared_at` by the auth user, so a switched Super Admin sees their own "Delete chat"
  applied to the other person's view; `/api/health` is public and runs a service-role
  count; web-push on Workers relies on `crypto.createECDH` — confirm with "Send a test
  alert" on production; without the proxy on Workers an expired session can't be saved
  from a server render (refresh happens in actions/the browser client instead).
- **Owner's 2026-11-26 audit/redesign list** (voice-dictated, 9 items; owner: "audit
  each and everything and make a proper plan... once I confirm, we go ahead";
  confirmed with "go ahead"). Status: (9) Switch role audit — done, Version 2.40
  above. (1, 5) Super Admin Home cleanup — done, Version 2.41 above. (7) Notes
  folders — done, Version 2.42 above. Still open: (2) drop AI reports/Analytics
  company-wide (keep code+data, or remove outright — owner to confirm; already gone
  for MANAGER specifically, Version 2.43 above); (3) Me screen shows "People" twice
  (read-only directory vs Admin → People) — needs a naming/merge decision; (4) Admin
  section has unnecessary things — owner to name which; (6) Me screen "access and
  grant" is confusing — wording fix or remove from view; (8) HOD-only
  support/escalation channel to the AI Automation team.
- **Paged reads:** Supabase returns at most 1,000 rows per request — use `fetchAll`
  (`src/lib/supabase/fetch-all.ts`) for lists that can grow. Chats load 100 messages a page.
- **Live refresh:** `LiveRefresh` reloads at most every 5 s and only screens that show the
  change (`src/lib/live-relevance.ts`); other screens catch up when opened.
- **Daily jobs:** `runDaily` (jobs.ts) marks a run succeeded only after it finishes; failed or
  stuck (15 min) runs are retried by the next tick.
- **My Notes are private:** RLS owner-only on `notes` / `note_files`; files via
  `/api/notes/files/<id>`; sharing to a chat adds a `files` row for that chat (same storage path).
- **Tools & Credentials** (`/tools`, one company page run by AI Automation): `tools` → many
  `tool_accounts`; each account login in Vault `tool_account_login:<account id>` (u / p / x), read
  only via `tool_account_login_get()` (service role) for keepers (`isToolsKeeper` /
  `is_tools_keeper_for`: AI Automation team, Manager, Admins, Super Admin) or a live approved
  `tool_access` (until taken back); every showing → `tool_reveals.account_id`.
- **Timer:** Supabase pg_cron `taskhub-tick` every 5 min → `public.call_app_tick()` →
  `POST /api/cron/tick` (Bearer secret from Vault `cron_secret`; `npm run set-cron-secret`).
- **Chat files:** new ones in R2 `mv-connect-files`, older ones in Supabase `chat-files`
  (Version 2.137), opened via `/api/files/<id>` (5-minute links).
- **Groups:** rules in `groupPowers()` (permissions.ts); group changes are `kind = 'system'` messages
  with JSON bodies (`src/lib/system-event.ts`); "All HODs" = `conversations.system_key = 'hods'`.
- **Then:** department trackers — the owner is collecting each team's choices with a form
  (artifact "TaskHub Tracker Choices"); build them once answers are in. Then Phase 4 (files) etc.
- **Cloudflare is primary now** (owner, 2026-11-28: "my complete code will be host on
  cloudflare from today onwards" — decided right after the Version 2.72 incident, and
  Vercel's own account separately found disabled on billing that day). Live:
  https://connect.mymoonshot.in and https://mvconnect.mymoonshot.in (Cloudflare) · Vercel
  (https://taskhub-six-eta.vercel.app) kept only as a secondary mirror, not the primary
  anymore · 43 people imported · HODs set (team_leads) · FOUNDER is shown as "Admin"
  (Vishal, Meghana); Super Admin = Harsh.
- No `taskhub-dev` project exists; DB checks are done as rolled-back trials on production via
  `npx supabase db query --linked -f <file>` (DO block ending in RAISE EXCEPTION).
- **Version 2.117** (branch `training-multi-department`, migration 7900): a training can
  belong to more than one department now, not just one. New table `training_teams`
  (training_id, team_id; soft-removed, never a real DELETE — same shape as
  `training_assignments`) replaces the old single `trainings.team_id` as the live source
  of truth for "which department(s) is this training for" (zero rows = company-wide,
  exactly as `team_id is null` did before); the old column is kept, untouched, for
  history and backfilled into the new table once in this migration. `TrainingForm`'s
  "For who?" field is a multi-select toggle-button group now (same pattern `AssignSheet`
  already used for picking departments to give a training to), not a single dropdown.
  The read rule (company-wide for all, a department's for its people, leaders read all)
  moved into a new security-definer function `can_read_training_for()` that checks every
  row in `training_teams` for a training, replacing `team_id`-based checks on `trainings`
  and `training_assignments` — `can_read_sop_for()` itself, and SOPs entirely, are
  untouched; this is a Trainings-only change. `assignTraining()`'s own restriction ("a
  department's training can only go to that department, others could not open it") now
  checks against the training's full department set instead of one team, so a training
  tied to several departments can be given to all of them in one go, exactly what was
  asked for. Owner, 2026-12-04: "the training can be given to the multiple time so add
  the feature i can select multiple team while allocating the training" — asked whether
  a training itself should be able to belong to more than one department (rather than
  this already working today for company-wide trainings via the existing multi-select
  assign picker), confirmed: "Yes — let it belong to several departments."
- **Version 2.118** (branch `manager-trainings-menu-link`, no DB change): the Manager's
  flat side menu (`sideGroups()`'s `flat` branch, `src/components/bottom-nav.tsx`) gets
  Trainings back, between SOPs and Me — Home · Messages · SOPs · Trainings · Me. Version
  2.65 had dropped it (and Guide) in the same pass; this only restores Trainings, Guide
  stays reachable from the Me screen's own link as before. No permission change was
  needed: `can_read_training_for()` (Version 2.117) already grants MANAGER full read
  access to every training via its leader-access-level bypass, and `/trainings` itself
  has no role gate — this was purely a missing menu link. Owner, 2026-12-05: "let the
  manger level people to see the training session."
- **Version 2.119** (branch `training-specific-people`, migration 8000): a training
  editor can now add any individual employee (any role — Employee, HOD, Manager, Admin,
  anyone) to a training's audience directly, with a "+" button right next to the
  existing department chips in `TrainingForm`'s "For who?" section — no group concept,
  no "HODs only" chip; both were floated earlier in the same conversation and
  explicitly set aside in favour of this simpler shape. Owner, 2026-12-08
  (paraphrased): "add plus button there so i can select any employ hod manger any one
  like that i want mass customize field." New table `training_people` (training_id,
  employee_id; soft-removed, never a real DELETE — same shape as `training_teams`) is
  a second, independent way into a training's audience alongside `training_teams`; a
  training is company-wide only when it has neither department rows nor
  specific-people rows. `inTrainingAudience()` (`src/lib/trainings.ts`) is the one
  place that checks both; `saveTraining()`'s narrowing guard (can't quietly cut
  someone off who already has it) and `assignTraining()`'s "outsideTeam" eligibility
  both now go through it, alongside a new `syncTrainingPeople()` mirroring
  `syncTrainingTeams()` exactly. **Also fixes a real read-access leak**, found and
  confirmed against live production data while building this: `can_read_training_for()`
  (Version 2.117/migration 7900) had a blanket `access_level in ('SUPER_ADMIN',
'FOUNDER','MANAGER','ADMIN')` bypass, so every Manager, Admin (Founder), HR Admin and
  Super Admin could read ANY training regardless of its own department scoping — a
  Sales-only training was readable by 7 leadership-role people outside Sales. The
  bypass is now exactly "Super Admin, or a member/HOD of the AI & Automation team"
  (mirroring `can_edit_sop_for()`'s own precedent exactly) — the people who actually
  manage trainings, not every senior access level. Confirmed against production,
  rolled back: the same Sales training now has 0 leadership-role readers outside
  Sales. **This narrows Version 2.118's own premise** — the Manager's Trainings menu
  link still works (company-wide trainings, the Manager's own department(s), and any
  training they're individually added to all still show), but a Manager no longer
  sees every department's training by default the way 2.118's text assumed.
- **MV Stats (new, multi-PR feature) — Part 1** (branch `mv-stats-templates`, migration
  8200): the pasted "Home Dashboard Stats Integration" spec (owner, 2026-12-09) assumed
  an "approved MV Stats" system already existed to integrate into — a repo-wide search
  found nothing of the kind (no schema, code or doc), confirmed with the owner via
  `AskUserQuestion`: build from scratch, split into a sequence of PRs. This PR is the
  foundation only — a team's HOD-configurable reporting template, nothing to submit
  against it yet. `stats_templates` (one row per team, pointing at its current
  version) + `stats_template_versions` (append-only — every save is a brand-new
  version, so a past submission will always stay interpretable against the template
  version active when it was made, once submissions exist) mirror the Trackers
  feature's own table/RLS/revoke-grant shape almost exactly (`can_see_stats_template_for`
  ~ `can_use_tracker_for`), deliberately **not** sharing Trackers' actual tables — audited
  and rejected as a base, since Trackers has no versioning and its stage-moving
  pipeline-item model doesn't fit a date-keyed daily-facts shape. `src/lib/stats.ts`:
  `statsFieldSchema` (key/label/type/required/options/aggregation/showOnHome/
  showOnChatSummary), `canSeeStatsTemplate`/`canSubmitStats`/`canManageStatsTemplate`/
  `canSeeTeamStats` (`teamId: string | null`, where `null` asks "any team at all" — the
  same nullable-team convention `canReceiveRule`/`canManageAutomation` already use, for
  deciding whether to show a menu link at all), and `connectionRate()` — deliberately
  never its own stored field, always Connected ÷ Calls Done computed from whichever
  totals are passed in, so every screen that shows it agrees. `src/server/stats.ts`:
  `loadStatsTemplate`/`loadStatsTemplateHistory` (session client, RLS) and
  `saveStatsTemplate` (service client; always inserts a new version, only advances
  `current_version` after it lands). UI: `/stats/template` (guarded by a
  `stats/layout.tsx` that 404s unless `canManageStatsTemplate(me, null)`), a team picker
  when the actor manages more than one team, `StatsTemplateBuilder` (mirrors
  `trackers/setup-sheet.tsx`'s field-editor pattern). Reachable from Me → "Stats
  template" — HOD, Admins and Super Admin only; left out of the Manager's own
  intentionally-trimmed Me screen (same reasoning as `showTools`/`showAnalytics`
  there), a judgement call flagged here rather than confirmed with the owner. Verified:
  lint/typecheck/format/337 unit tests/column-grants/20 e2e tests, and a rolled-back
  trial of the migration against production (table/trigger/function/RLS creation plus
  an insert + `can_see_stats_template_for()` call, all clean). Could not click-test
  the live UI (no sign-in credentials for a real account in this session).
  **Next parts, per the owner's "split into PRs" decision:** PR 2 (Messages → Submit
  Stats: a new `messages.kind = 'stats'`, mirroring the Poll feature's own
  message-kind-plus-child-table shape, with an idempotent
  `(employee_id, template_id, reporting_date, campaign)` upsert as the anti-duplicate/
  anti-double-counting mechanism), PR 3 (Employee Home "My Stats"), PR 4 (HOD Home
  "Team Stats" + export), PR 5 (Management/Analytics department-wise rollups, reusing
  `groupRows()`). Historical manually-typed chat stats are explicitly untouched and out
  of scope for this whole feature, per the spec's own instruction.
- **MV Stats — Part 2** (branch `mv-stats-submissions`, migration 8300): Submit Stats,
  from a team chat. `messages.kind` gains `'stats'` (same drop/re-add
  `messages_kind_check` pattern the Poll feature used); `stats_submissions` is the one
  living row per employee + template + reporting date + campaign — a unique constraint
  plus `upsert` is the entire anti-duplicate/anti-double-counting/multi-campaign
  mechanism from the owner's spec (section 6), no separate idempotency-key column
  needed. The chat itself never edits a past message: every submit or correction posts
  its own new, immutable `stats_submission_cards` row (snapshotting only the
  `showOnChatSummary` fields, each frozen with its own label via a new
  `cardFieldsFor()` so an old card stays readable even after the template's labels or
  fields change) linked to a brand-new `messages` row — mirrors the Poll feature's own
  message-plus-child-table shape (`createPoll()` in `src/server/polls.ts`) almost
  exactly. `submitStats()` (`src/server/stats.ts`): resolves the conversation's own
  team (refuses anything that isn't a `kind = 'team'` chat — Submit Stats doesn't apply
  to DMs/custom groups), `canSubmitStats`, reporting date can't be in the future
  (`istDate()`), campaign must be one of the template's own (or `''` when it has none),
  `cleanStatsValues()`/`missingRequiredField()` (new in `src/lib/stats.ts`, the same
  "typing 0 keeps it, leaving it blank drops it" convention Trackers' `cleanValues`
  already used — satisfies the spec's "distinguish missing data from actual zero"
  requirement for free). `can_see_team_stats_for()` (new RLS function, HOD-of-team or
  company view) plus an "own row" OR-clause is `stats_submissions`' read policy — a
  plain team member reads only their own rows, never a teammate's, until PR 4 adds the
  HOD's own aggregate view. `stats_submission_history` (append-only, a trigger mirrors
  `tracker_item_history`'s diff-the-jsonb-keys pattern) records every correction, who
  and what changed. UI: a new `StatsMessage` chat-card component
  (`src/components/messages/stats-message.tsx`, mirrors `poll-message.tsx`) and
  `SubmitStatsSheet` (`chat-extras.tsx`, mirrors `CreatePollSheet`) behind a new
  "Submit Stats" entry in the "+" attach menu, shown only when the open chat is a team
  chat and `canSubmitStats` — with a plain "ask your HOD" message instead of a form
  when the team has no template yet. Verified: lint/typecheck/format/342 unit tests (5
  new)/column-grants/20 e2e tests, and a rolled-back trial of both migrations together
  against production — including an explicit assertion that submitting twice for the
  same day collapses to one row, not two. Could not click-test the live submit flow
  (no sign-in credentials for a real account in this session). **Next:** PR 3
  (Employee Home "My Stats"), reading from `stats_submissions` the same way this PR
  writes to it.
- **MV Stats — Part 3** (branch `mv-stats-home`, no DB change): "My Stats" on Home, for
  whoever submits stats for their team (Employee or HOD — the same reach as
  `canSubmitStats`). Read-only: submitting still only happens from the team chat
  (part 2); this just shows what's already there. `loadMyStats()`
  (`src/server/stats.ts`) reads only the viewer's own `stats_submissions` rows (session
  client, RLS — never a service-role read of someone else's numbers) for Today / This
  week / This month (`?stats=` on Home, a plain query param like the Board's own range
  filter), and a new pure `aggregateMyStats()` (`src/lib/stats.ts`) rolls the days in
  range into one summary per campaign using each field's own aggregation rule
  (sum/avg/min/max/last) — a text/choice field always takes the most recent day's value
  instead, since summing text makes no sense. Only a template's `showOnHome` fields
  ever show here, in template order, plus the connection rate when both `calls_done`
  and `connected` are present. `MyStatsCard` (`src/components/stats/my-stats-card.tsx`)
  is skipped by the Home page entirely (query not even run) for every role that could
  never submit stats, same Cloudflare-CPU-budget discipline as the rest of Home's own
  role-gated queries. Verified: lint/typecheck/format/346 unit tests (4 new)/
  column-grants/20 e2e tests (no migration in this PR, so no production DB trial
  needed). Could not click-test the live Home card (no sign-in credentials for a real
  account in this session). **Next:** PR 4 (HOD Home "Team Stats" + export).
- **MV Stats — Part 4** (branch `mv-stats-team-view`, no DB change): the HOD's own
  Home "Team Stats" — the whole team's numbers (Consolidated) or one row per team
  member (Individual), same Today/This week/This month filter as "My Stats", plus an
  Excel download. `loadTeamStats()` (`src/server/stats.ts`) is gated by the existing
  `canSeeTeamStats()` (HOD of the team, or a company-wide role — never a plain team
  member, who still only ever gets their own rows via `loadMyStats`); it takes the
  team's active roster as an argument (the caller's already-loaded directory) so
  `employees` always has one row per real team member, including someone who hasn't
  submitted at all in range — not just the ones who have. Both the consolidated and
  per-employee totals reuse `aggregateMyStats()` from part 3 as-is (it only ever
  groups by campaign, never cares whose rows they are), so no new aggregation logic
  was needed. `TeamStatsCard` (`src/components/stats/team-stats-card.tsx`) mirrors
  `TeamTable`'s own table styling (`src/components/dashboard/parts.tsx`) for the
  Individual view; `GET /api/stats/team/export` (mirrors `/api/projects/export`'s own
  shape, `buildXlsx()`, no new dependency) gives the same numbers as a two-sheet
  Excel file. Scoped to the HOD's own team(s) only — company-wide, department-wise
  rollups for Management/Analytics are a separate PR 5, reusing `groupRows()`.
  Verified: lint/typecheck/format/346 unit tests/column-grants/20 e2e tests (no
  migration in this PR). Could not click-test the live card or the download (no
  sign-in credentials for a real account in this session). **Next:** PR 5
  (Management/Analytics department-wise rollups).
- **MV Stats — Super Admin can submit, not just set up templates** (branch
  `stats-super-admin-submit`, no DB change): `canSubmitStats()` (`src/lib/stats.ts`)
  now also allows the Super Admin, for any team, not only a team's own members/HOD —
  found testing live: the Super Admin could already set a team's template up
  (`canManageStatsTemplate`) but had no way to actually try "Submit Stats" without
  switching view to someone on the team, since they're not on any team's own roster.
  A Manager or Admin (Founder) still can't submit, unchanged. No RLS/migration change
  needed — writes to `stats_submissions` already go through this one TypeScript
  check in the service-role `submitStats()` server action, not a client-side RLS
  policy. Owner, live: "let the super admin has the access to... the submit stats."
- **MV Stats — Submit Stats in any group chat, not just a team's own** (branch
  `stats-submit-any-group`, no DB change): owner, by design choice (asked and
  confirmed): "Submit Stats" now shows in every group chat — a team's own chat, any
  custom group, and "All HODs" — not only a team's own chat as before; a DM and
  "MV announcements" still don't get it. Since a non-team chat has no `team_id` of its
  own, the sheet gets a "Team" picker in that case (`submittableTeamIds()` in
  `src/lib/stats.ts`: every team the submitter may submit for — any team at all for
  the Super Admin, same reach as `canSubmitStats`), and a new
  `loadStatsTemplateForTeamAction()` loads the picked team's template on demand (gated
  by `canSubmitStats` again, server-side) rather than preloading every candidate
  team's template up front. `submitStats()` (`src/server/stats.ts`) now accepts
  `group` conversations too and resolves the team from
  `conversation.team_id ?? input.teamId` — a team's own chat still always wins on its
  own team regardless of what a client sends, so this adds no way to submit under the
  wrong team there. Since a custom group or "All HODs" can now carry more than one
  team's reports, every stats chat card shows which team it's for
  (`stats_submission_cards.team_id`, joined to `teams.name`, in `loadStatsCards()` /
  `StatsMessage`) — previously implicit from the team chat's own header, now spelled
  out always, in every chat.
- **WhatsApp alerts via Wati** (branch `whatsapp-alerts-wati`, migration 8500): every
  notification MV Connect already sends (every `AlertKind`, bell + push — chat
  messages, task updates, mentions, everything) now also tries a WhatsApp message
  through the owner's Wati account, for anyone who has a WhatsApp number saved.
  `employees.phone` (new, restricted column — same shape as `employees.notes`,
  `-- no-authenticated-grant: phone`) is set per person in Admin → People (a new
  "WhatsApp number" field, next to `title`) — nobody is pre-filled, not a CSV/bulk
  field, just a few people typed in by whoever already manages people. `src/lib/
wati.ts` (`waConfigured()`/`sendWhatsApp()`, modeled on `src/lib/push.ts` — never
  throws, an 8s `AbortController` timeout, same discipline as `src/server/
link-preview.ts`'s own outbound fetch) is a second fan-out inside `notify()`'s
  existing `after()` block, parallel to `pushTo()` (`waTo()` in `src/server/notify.ts`,
  gated by `waConfigured()`). One single Wati template (`mv_connect_alert`, 3 body
  variables: title, detail, link) is reused for every alert kind — WhatsApp only
  allows pre-approved templates, not free text, so there's no per-kind template, just
  the alert's own already-localized `title`/`body` (next-intl, `notify.*` in
  `messages/en.json`) filled in, plus a closing line telling people to reply inside
  MV Connect, not on WhatsApp (a reply typed on WhatsApp goes to the Wati inbox, not
  back into MV Connect). A mention/reply alert also now names the chat it happened in
  — `conversationGroupName()` (`src/server/messages.ts`: the team's own name for a
  team chat, `conversations.title` for a custom group/"All HODs"/"MV announcements",
  null for a DM, where a mention/reply never happens) — so "Vishal mentioned you"
  became "Vishal mentioned you in Sales," improving today's bell/push text for
  mentions too, not just WhatsApp. "Send a test alert" (Me screen) and `/api/health`
  (`whatsAppAlerts: ok | missing`) both cover WhatsApp now, same pattern as push.
  **Still needs the owner, not a guess, before this can actually send anything:**
  (1) the exact Wati API request shape for their own tenant — Wati's documented shape
  differs by API version/account, `src/lib/wati.ts` currently assumes the commonly
  documented `POST .../api/v2/sendTemplateMessage?whatsappNumber=...`; (2) submitting
  the template's wording in their Wati dashboard and waiting for Meta's approval —
  nothing can send until it's approved; (3) the three `WATI_*` env vars (`.env.local`,
  Vercel, Cloudflare). Verified: lint/typecheck/format/384 unit tests (18 new:
  `wati.test.ts`, `notify.test.ts`, `messages.test.ts`)/column-grants/20 e2e tests,
  and a rolled-back trial of the migration against production. Could not live-test an
  actual WhatsApp send in this session (no Wati credentials or approved template
  exist yet). Owner, voice-dictated, 2026-12-11: WhatsApp (via "Vati," confirmed as
  Wati) alerts for mentions and every update, since "most of the things are on
  WhatsApp" and MV Connect's own push notifications get missed; confirmed scope
  (every notification, not just mentions; phone numbers typed in for a few people via
  Admin → People, Super Admin included; mentions should name the group: "in this
  group, Vishal mentioned you"; the message should tell people to reply on MV Connect).
- **WhatsApp alerts — real Wati v3 request shape** (branch `wati-v3-request-shape`, no
  DB change): `src/lib/wati.ts`'s original request shape was a guess at the commonly
  documented Wati v2 API; the owner had Claude in Chrome create and submit the
  `mv_connect_alert` template directly in their real Wati dashboard (now Pending Meta
  approval) and read the account's own API Documentation page, which showed the real
  shape is v3 and meaningfully different — `POST {base}/messageTemplates/send` (no
  `whatsappNumber` query param), with a `recipients` array (one entry per phone) each
  carrying its own `custom_params`, not a flat top-level `parameters` array.
  `sendWhatsApp()` now sends that shape, and strips a phone number down to digits only
  for `recipients[].target` (Wati doesn't want a leading "+"). Parameter names "1"/"2"/
  "3" (matching the template's `{{1}}`/`{{2}}`/`{{3}}` placeholders) are Wati's own
  documented convention for a numbered-variable template, not independently confirmed
  against a real send. `WATI_API_BASE_URL` is the v3 base (e.g.
  `https://live-mt-server.wati.io/api/ext/v3`), no trailing path — `.env.example`
  updated to say so. The sending number is the account's only connected channel,
  `+91 88281 13370`, set as `default`, so the code never needs to pick a `channel`.
  Verified: lint/typecheck/format/385 unit tests (1 new)/column-grants/20 e2e tests.
  Still can't be live-tested — the template is still Pending Meta approval, and the
  real `WATI_*` secrets aren't set anywhere yet.
- **WhatsApp alerts — first real send, and a country-code fix** (no branch — a direct
  hotfix once the template was approved; no DB change): `mv_connect_alert` got Meta's
  approval; the owner set the three `WATI_*` secrets on Cloudflare
  (`wrangler secret put`, watched live with `wrangler tail`) and tried "Send a test
  alert." Two real issues, found live, in order: (1) the first `WATI_API_TOKEN` value
  was truncated/wrong — Wati returned `401 invalid_token`, fixed by re-copying the
  token with Wati's own Copy button instead of a manual selection, and re-running
  `wrangler secret put WATI_API_TOKEN`; (2) with a valid token, Wati returned `200 OK`
  (no error logged) but the message never arrived — the stored number (confirmed via a
  rolled-back production query) was a bare 10-digit Indian mobile number with no
  country code, which Wati silently can't resolve to a WhatsApp account. Rather than
  asking everyone to type a country code, the owner's call: "keep it as 10 digit only
  all are indian here." `sendWhatsApp()` (`src/lib/wati.ts`) now adds `91` itself
  whenever the stripped number is exactly 10 digits, leaving anything longer (someone
  who did paste a country code) untouched; the Admin → People hint/placeholder
  (`personPhoneHint`/`personPhonePlaceholder` in `messages/en.json`) now asks for a
  plain 10-digit number instead of one with "+91". Verified:
  lint/typecheck/format/386 unit tests (1 new)/column-grants/20 e2e tests.
- **WhatsApp alerts — root cause of every failed send: Meta's own new-number
  throttle, not our code** (branch `wati-debug-logging`, no DB change). With the
  country-code fix live, every send still failed — `sendWhatsApp()` now logs the full
  response body on success too (`console.log`, visible via `wrangler tail`), since a
  200 OK from Wati only means "accepted into the send queue," never "delivered";
  real delivery status is async and only ever shows up in Wati's own dashboard. Using
  Claude in Chrome directly on the live Wati dashboard (Campaigns → the failed
  send's own ⚠, hovered) found the real reason: _"Message undeliverable as Meta has
  restricted it for higher quality messaging - retry again in a few days."_ This is
  Meta's own anti-spam pacing limit on a fresh, low-volume WhatsApp Business number —
  not a bug in this app, Wati's setup, or the template; there is no code fix. Two
  things the same investigation ruled out as real issues: an older send that still
  used the pre-rename template name was just from before `WATI_TEMPLATE_NAME` got
  updated to `mv_connect_alert_v2`, not a lingering reference anywhere in code; and a
  stray contact Wati created under what looked like a wrong `+93` (Afghanistan)
  country code was from the _original_ send, before the country-code fix shipped —
  every send since has correctly reached the real recipient's own number. **Standing
  advice for next time:** don't retry repeatedly in a short window once this error
  appears — it can worsen the number's own quality signal — wait at least a day,
  then try "Send a test alert" once more. Verified: lint/typecheck/386 unit
  tests/clean build. Not yet deployed via the normal PR flow — this was deployed
  directly to Cloudflare mid-investigation for speed; merged into `main` the normal
  way once the root cause was found.
- **Phone alerts ask themselves, like WhatsApp** (branch
  `auto-request-notification-permission`, no DB change): a follow-up to an audit of
  the whole notification system (bell + push + WhatsApp), prompted by "its not
  working properly like whatsapp." That audit, checked against production data (22
  push subscriptions, 16 used in the last 7 days; notification volume matching real
  task/chat activity 1:1), found the bell/push pipeline itself healthy — the real gap
  was that `NotificationPrompt` (Version 2.102) only showed a banner with a "Turn on
  alerts" button, needing a tap before the browser's own permission dialog ever
  appeared, unlike WhatsApp or any native app, which asks the moment it opens.
  `NotificationPrompt` (`src/components/notifications/notification-prompt.tsx`) now
  calls `turnOn()` itself, once, the instant `usePhoneAlerts()` reports the state as
  "off" — no click needed — guarded by a `useRef` so it never re-fires after the
  browser's dialog is answered; the banner and its button stay only as a fallback,
  for when the person closes that dialog without choosing (state stays "off") or the
  browser declines to show it unprompted. The week-long "Not now" snooze (its own
  dismiss button) is unchanged. `Notification.requestPermission()` itself has never
  required a user gesture (unlike `geolocation`), so this needed no browser-API
  workaround — only moving the one call earlier. Verified: lint/typecheck/format/386
  unit tests/column-grants/20 e2e tests, all clean; could not click-test the real
  permission-dialog flow live (no sign-in credentials for a real account in this
  session). Also surfaced by that same audit, not yet acted on: only 3 of 45 active
  employees have a WhatsApp number saved at all, and `sendWhatsApp()`
  (`src/lib/wati.ts`) assumes any saved number is a clean 10-digit mobile with no
  format check on save (`src/server/people.ts`) — today's 3 are clean, but nothing
  stops a future typo (a leading 0, a doubled "0091") from silently breaking that one
  person's WhatsApp alerts. Today's actual "WhatsApp not working" is Meta's own
  throttle on the fresh Wati number (see the entry above) — unrelated, external, no
  code fix.
- **Version 2.126** (branch `v2.126-page-colours-clay-icons`, no DB change): owner's
  UI/UX polish pass, 2026-12-11/12. `PageHeader` (`src/components/ui/page-header.tsx`)
  replaces every page's hand-written `<h1>`: a banner tinted in the page's own colour
  (`PAGE_COLORS` in `src/lib/page-theme.ts` — 28 pages, no colour repeated, owner: "don't
  repeat the color"), a hand-drawn 3D "clay" SVG icon per page (`ClayIcon`,
  `src/components/ui/clay-icon.tsx`, one hue each; all shown on `/dev/ui`), a subtitle
  (`pageHeader.*` in `messages/en.json`) and optional live numbers (`stats`). The side
  menu and phone bottom bar colour each entry the same way (`tabColor()` +
  `NAV_PAGE` in `bottom-nav.tsx`). Colour mixes are tokens in `globals.css`
  (`--tint-mix/-lift/-text/-sub`) chosen to pass WCAG AA in light AND dark mode — change
  them only after re-checking contrast. The side menu (`[data-nav-theme="royal"]`) now
  has dark-mode variants (it used to stay light in dark mode). `public/sw.js` skips its
  `/_next/static` cache on localhost only (it served stale dev code); production
  caching is unchanged. Tested before release: `check:full`, both builds, every page
  crawled, production-build page times 0.22–0.65 s.
- **Version 2.127** (branch `v2.127-no-pink-tint`, no DB change): removed the faint
  pink/lilac tint from the side menu, cards and page background (`globals.css`).
- **Version 2.128** (branch `v2.128-stats-multiple-templates`, migration 8600): MV Stats
  allows several templates per team (owner, 2026-12-12: "let users select a template...
  analyze according to the stats name"). Migration 8600 drops the
  `stats_templates_team_id_key` unique rule and adds `stats_templates.archived_at`
  (hide, never delete). `src/server/stats.ts`: `loadStatsTemplates(teamId,
{includeArchived})` replaces `loadStatsTemplate`; `saveStatsTemplate(actor, teamId,
templateId | null, raw)` (null = new); `setStatsTemplateArchived`; `submitStats`
  takes `templateId` (must be an active template of the team; without one, only a team
  with exactly one template is accepted); `loadMyStats` returns one entry per template;
  `loadTeamStats(..., templateId)` lists `templates` (archived too, so received stats
  stay viewable). UI: template list + "New template" + Archive/Restore on
  `/stats/template?team=&template=` (`template=new`), "Which stats are you sending?"
  in `SubmitStatsSheet`, a template picker on Home Team Stats (`?teamTemplate=`) and
  `/api/stats/team/export?template=`. Existing 8 submissions all stay under their
  team's "Daily Stats". Old code broke for a team with 2+ templates (`maybeSingle`), so
  migration and code went live the same day.

- **Version 2.129** (branch `v2.129-stats-events-approval`, migrations 8700 + 8800, both
  applied before merge): Sales' event reporting (owner, 2026-12-12, from Sagar's "TIM 2.7"
  call report). Template versions gain `lead_fields` (which fields count calls made /
  converted), `starts_on`/`ends_on` and `caller_ids` (empty = whole team).
  New tables `stats_lead_allotments` (leads per caller per template), `stats_leaves`,
  `stats_day_approvals`, `stats_review_log` (append-only). `canReviewStats` = Super
  Admin or the team's HOD; `isStatsCaller`, `inStatsEvent`, `statsTemplateOpen` (start →
  end + `STATS_LATE_DAYS`), `leadSummary` in `src/lib/stats.ts`. `submitStats` refuses
  `notCaller` / `outsideEvent` / `dayApproved`; `reviewerSaveStats`, `setStatsLeave`,
  `setStatsDayApproved`, `saveLeadAllotments` in `src/server/stats.ts`; screen
  `/stats/review`. Days before `STATS_APPROVAL_FROM` (2026-12-12) count as approved.
  Management sees approved days only. Tick job `stats_due` (`statsDueReminders`) at each
  template's `deadline_time`. Home: `StatsRow` (collapsible, full width) for My Stats /
  Team Stats; Home grids span a lone last box (`[&>*:last-child:nth-child(odd)]:col-span-2`).
  `/dev/stats-demo` = sample-data view of the stats rows, `next dev` only.
- **Version 2.130** (branch `v2.130-stats-template-delete`, migration 8900, applied before
  merge): `purge_stats_template()` — Super Admin "Delete forever" for an archived stats
  template (`PurgeKind` "statsTemplate" in `src/server/purge.ts`); refuses a template with
  any `stats_submissions` (those stay archived — owner: received stats are never deleted);
  removes its versions, lead allotments, day approvals and review log rows.
  `countStatsSent()` decides whether the page shows the button. Owner, 2026-12-12: "remove
  the test data and let the super admin have the access to delete it" — Sales "Test" and
  "Test 2" were deleted with it.
- **Version 2.131** (branch `v2.131-team-stats-defaults`, no DB change): Home Team Stats
  opens by default (`defaultOpen`) in the Individual view; Management / Super Admin
  default to the Sales team (slug `sales`), an HOD to their own team. Owner, 2026-12-12,
  from a screenshot of Team Stats → Sales → Individual: "this should be by default."
- **Version 2.132** (branch `fix-training-management-read`, migration 9000, not yet
  pushed): restores FOUNDER/MANAGER ("Management" access — in the real database,
  Vishal, Meghana and Devang are all stored as `MANAGER`, per the Version 2.62
  finding) to `can_read_training_for()`'s leadership bypass, so clicking "All" on
  Trainings shows every department's trainings again, not just company-wide ones,
  their own department's, and ones they were personally added to. Version 2.119
  (migration 8000) had narrowed this down to Super Admin + AI & Automation only,
  after finding a Sales-only training was readable by every leadership-role person
  outside Sales — but that also meant Management lost the company-wide overview
  they need. HR Admin (`ADMIN`) is deliberately left out of this bypass — not named
  in the owner's ask, and confirmed still correctly excluded in the rolled-back
  trial below, so the original "leak" fix for that role stays intact. Verified
  directly against production, rolled back: before pushing, Devang and Vishal
  (both `MANAGER`) could not read a Sales-only training; after, both can, while
  Priya Kotian (`ADMIN`/HR Admin) still cannot. Owner, 2026-12-14: "vishal sir is
  in management acces so let them see everyones after clicking on all they are not
  able to see whole team which training is given" — checked locally first, per the
  owner's own instruction; migration not yet pushed, needs the owner's go-ahead.
- **Version 2.133** (branch `fix-training-management-read`, no DB change, not yet
  pushed): the same conversation's follow-up — "only super admin and management
  has the access to see training complete... to have a look to whom it's given,
  who [completed]." The company-wide Training tracker (Version 2.56,
  `loadTrainingTracker`) was Super-Admin-only; `canSeeTrainingTracker()`
  (`src/lib/trainings.ts`) widens it to Super Admin + Management (FOUNDER/
  MANAGER), same scope as Version 2.132's read fix, HR Admin still excluded.
  Since Management can't reach `/admin` at all (`canManagePeople()` doesn't
  include MANAGER), the page moved from `/admin/trainings` to `/trainings/tracker`
  — its own guard, no longer riding on the unrelated "manage people" admin
  bundle; the Admin index's own card (Super Admin only) now points at the new
  path. A "Training tracker" link also appears on the Trainings list page itself
  for whoever `canSeeTrainingTracker`, since Management has no other way to find
  it (Super Admin still also has it via Admin). **Also found and fixed in the
  same PR**: the tracker itself was always empty for everyone, Super Admin
  included — it only ever counted people with a formal `training_assignments`
  row (the separate "give it a due date" flow), and production has exactly
  **0** of those live, despite 12 trainings already given to departments/people
  (31 `training_teams` rows, 12 `training_people` rows) and completions already
  happening (1 `training_completions` row) — confirmed directly against
  production. `audienceOf()` (`src/lib/trainings.ts`) now computes "who must do
  this" from the training's own audience (its departments' active members plus
  any named people, or everyone if neither is set — the same reach
  `inTrainingAudience` already tests one person against), not from assignments;
  `loadTrainingTracker` uses it instead. Owner, 2026-12-14, after trying the
  widened-access version: "management must know which department which
  training is allocated... who has done... tracking." Verified live, locally:
  switched to Vishal (stored `MANAGER`) via Switch view — the tracker now shows
  all 12 trainings with their real departments, done counts and the actual
  people still pending, identical to what Super Admin sees. Not yet pushed — no
  migration needed (both fixes are TypeScript-only), but still following "check
  it locally only" before this is deployed.
- **Version 2.134** (branch `v2.134-chat-photo-viewer-reply-privately`, no DB change):
  chat photos and private replies, WhatsApp style (owner, 2026-12-14). `ImageLightbox`
  (`src/components/ui/image-lightbox.tsx`) is portaled to `<body>` (inside the chat's
  `glass` panel a `fixed` child stuck to the panel — the viewer opened squeezed, photo
  off-screen, no close button); top bar = sender + time, photo fitted, caption,
  thumbnail strip, swipe on phones, solid black edge to edge; bottom buttons Forward
  (opens `ForwardSheet`) and "Message <name>". Chat bubbles, photos and date pills have
  a border on all sides; single photos one steady width; `PhotoGroup` uses the same
  avatar column, in-bubble name and day label as text messages. On phones the open
  chat fills the screen down to the bottom bar (negative margins cancel `main`'s
  padding). **Reply privately** (message ⋯ menu in groups, and the viewer's button):
  `/messages/dm/<person>?replyTo=<msg>` → the DM opens with that group message quoted
  (`privateReply` prop, read by `loadQuotedMessages`, session client/RLS).
  `sendMessage` now accepts a `reply_to` from another chat only in a DM, and only when
  every DM member is still in that group. Quotes not in the loaded list are fetched by
  `loadQuotedMessagesAction` and shown as "Name · Group".
- **Version 2.135** (branch `v2.135-share-any-file-type`, migration 9100): any file type can
  be shared in chat, on a task and in Notes (owner, 2026-12-14: "check that all type of files can
  we share"). The app already allowed every type (`isAllowedMime`, Version 2.48) but the
  `chat-files` bucket kept its own list (photos, PDF, Word, audio), so Excel, PowerPoint, video,
  ZIP, CSV, text and typeless files failed with a plain "something went wrong". Migration 9100 sets
  its `allowed_mime_types` to null; size limits unchanged (app 15 MB, bucket 25 MB). The task and
  Notes file pickers no longer limit types (`accept` removed; a task also takes audio now), and a
  chat file row shows its real type (`fileTypeLabel`: "XLSX", "MP4"…) instead of always "PDF".
- **Version 2.136** (branch `v2.136-team-stats-one-table`, no DB change): Home → Team Stats →
  Individual showed the same people twice (the day's numbers, then a separate "Leads" table).
  Now one table in one bordered box (`team-stats-card.tsx`): group headings "Leads (all days)"
  (`stats.leadsGroup`) and the chosen period, Days on leave last, a Total row for every column
  (period totals from `consolidated`), name column pinned when swiping sideways on phones.
  Owner, 2026-12-14: "why 2 times its appering... proper rows and proper box."
- **Version 2.137** (branch `v2.137-stats-template-window-report`, no DB change): Sales stats
  templates (owner, 2026-12-16). Start / end **times** next to the event dates, a **Monthly**
  frequency, **Ask for stats at** and **Approve automatically at** — all stored in the existing
  `stats_template_versions.lead_fields` JSON (`timesOf()` in `src/server/stats.ts`; a monthly
  template stores "weekly" in the `frequency` column, which only allows daily/weekly). A
  template shows in Submit Stats only from its start moment to its end moment
  (`statsTemplateStatus` / `statsTemplateOpen`, the old 3 late days are gone; `submitStats`
  refuses `templateClosed`), and always stays in Stats templates. Timer: `statsAskReminders`
  ("Submit your stats today", alert kind `stats_ask`, days by `isStatsAskDay`: working days /
  first working day of the week / of the month; events every day) and `statsAutoApprove`
  (days not approved by the HOD are approved as the SYSTEM account, review log detail
  "auto"; reopened days are left alone). **Template history** = `/stats/template?view=history`
  (`TemplateHistory`), and Home → Team Stats → **Generate report** (`StatsReportButton`,
  `GET /api/stats/report`, `loadStatsReport` = `loadTeamStats` with range `"all"` and every
  field) share one `StatsReportView`; `CenterPopup` gained `wide`.
- **Version 2.138** (branch `v2.138-stats-report-summary-detailed`, no DB change): the stats
  report pop-up / Template history has two tabs, from Sales' Excel "TIM 2.7 Call Report" but
  in plain words and with no sideways scrolling (owner, 2026-12-16): **Summary** (big boxes
  Leads given / Calls made / Still to call / Paid / Paid out of leads, a "Called X of Y"
  bar, Call results with "% of leads" — Connected / Not connected "% of calls" — and a
  5-column "Each caller" table) and **Detailed** (Whole team box + one card per caller).
  Formulas as the sheet: still to call = leads − calls made, paid out of leads = paid ÷
  leads, 2-decimal %. `effectiveLeadFields()` (src/lib/stats.ts) finds the calls-made /
  paid fields by key or label when a template didn't set them (INTERESTED STATS's
  Conversion was blank). Also fixed: 2.137's `stats.status` object overwrote the Review
  screen's "Status" heading — renamed `stats.templateStatus`.
- **Version 2.140** (branch `v2.140-dropdowns-people-me-admin`, no DB change): owner's UI pass,
  2026-12-16. **Dropdowns:** the shared `Select` (`src/components/ui/select.tsx`, re-exported
  from `field.tsx`) is now a Radix Select styled like the app (rounded card, tick on the chosen
  line, 44px rows) instead of the browser's grey list — same API as a native `<select>`
  (`value`, `onChange(e.target.value)`, `<option>` children; `<option value="" disabled>` =
  placeholder; a `""` item travels as `__empty__`). `Field` passes its label down
  (`FieldLabelProvider`) so the dropdown is announced by it. Other `<select>`s get one arrow
  style in `globals.css`. **People:** Me → People directory and Admin → Members (renamed from
  "People directory") are one A–Z list each, team names as coloured tags (`TeamTag`), with
  Department/Team and Role dropdowns (All roles, Employee … Super Admin); team rename moved
  next to the Team dropdown. **Me / Admin:** shortcuts are a 2–3 column grid of `LinkTile`s
  in each page's colour; Admin lost the "Later updates" card. `EmptyState` is full width.
- **Version 2.141** (branch `v2.141-alert-sound`, no DB change): WhatsApp-style alert sound
  (owner, 2026-12-16). `src/lib/alert-sound.ts` makes a short two-note "pop" with the Web
  Audio API (no audio file, nothing copied); `AlertsProvider` plays it for a new bell alert and
  for a chat message from someone else (not for a chat I muted — `muted_until`, read from my own
  membership row, cached 60 s), only while the page is visible, at most once per 1.5 s. Push
  alerts (`public/sw.js`) are `silent: false` with a double vibrate; browsers do not let a site
  choose the push sound file. Me → Phone alerts: "Alert sound" on/off per device
  (localStorage `mv-alert-sound`) + Play. Also confirmed: web-push encrypts correctly on
  Cloudflare Workers (`nodejs_compat`) and live pushes are being delivered from there.
- **Version 2.142** (branch `v2.142-blocked-alerts-help`, no DB change): blocked alerts
  (owner, 2026-12-16: "notification is the main thing"). Once someone taps "Block", a site can
  never ask again, so `NotificationPrompt` now shows a red "Notifications are blocked" banner on
  every page (✕ hides it one day only, localStorage `mv-alerts-blocked-snoozed-until`) with
  "Show me how" → `BlockedAlertsHelp` (`src/components/notifications/blocked-alerts-help.tsx`):
  3 steps for this device (computer / Android browser / Android installed app / iPhone,
  `alerts.blockedSteps.*`) + "I've allowed it – check again". The Me card shows the same steps.
  `usePhoneAlerts` re-checks on `permissions.query("notifications").onchange` and when the page
  becomes visible, and finishes subscribing on its own when permission is already granted.
- **Version 2.139** (branch `v2.138-install-app-button`, no DB change): **"Install app"** at the
  bottom of the computer side menu (owner, 2026-12-16: "a simple button which will do all the
  work so people can just download the app" — the owner chose the installed web app over a
  wrapped .exe because a WebView2 wrapper has no Web Push, so alerts would stop).
  `InstallAppButton` (`src/components/layout/install-app-button.tsx`): one click shows
  Chrome / Edge's own install window; where that isn't offered (Safari, Firefox, browser not
  ready) the click shows 3 steps for that browser (`installApp.steps.*`). The install event
  is now caught once, app-wide, in `src/lib/use-install-app.ts` (module-level listener, so it
  isn't missed before React starts); the Me screen's install card (`usePhoneAlerts`) reads the
  same store instead of its own listener, so the two never race for the one event. Hidden
  once installed: in the app window (`display-mode: standalone`) and also in plain browser
  tabs on that device, via localStorage `mv-app-installed` (shared by the app window and the
  browser), cleared again if the browser later offers to install (it only does when the app
  is gone). Alerts are unchanged: the installed app uses the same browser profile, so the
  existing push subscription keeps working.
- **Merged with main, 2026-12-16** (branch `knowledge-news`): the News/Updates, R2 file
  storage, profile photo and chat-edit entries below were built on a branch that started
  before PRs #242–#248; they were merged on top of main so one build has everyone's work.
  **Rule: before any build or deploy, `git fetch upstream` and merge `upstream/main` first —
  a deploy from a branch without the latest main removes other people's live features.**
- **Version 2.136-news** (branch `knowledge-news`, migration 9200): **Knowledge → News**, fed by
  the owner's **MV Research Lab** connector (a separate Python service, `mv research lab/
mv-research-connector` on the owner's Desktop). Owner, 2026-12-15: "its a news based which
  gives latest news as per department add news section as per mv connect theme add in the
  knowledge section . its just news make it a connecter ... do not change other ui". The
  connector **pushes** (its "Option B") to `/api/integrations/research/{health, news,
news/batch, news/<external_id>}` — exactly the paths its own `mv_connect_contract.yaml`
  proposed — with `Authorization: Bearer RESEARCH_CONNECTOR_TOKEN` (Worker secret, ≥ 32 chars,
  constant-time check like `/api/cron/tick`; `/api/integrations/` is in `PUBLIC_PATHS` because
  the token, not a sign-in, guards it). Writes: service client into `research_news`
  (`external_id` primary key = the connector's sha256 of the URL; create → 409 if present,
  PUT updates, batch upserts ≤ 25 and answers `{results:[{external_id,id,ok}]}`; nothing
  deleted, `archived_at` to hide). Payload checked by `researchNewsSchema`
  (`src/lib/research-news.ts`: http(s) links only, id `[A-Za-z0-9_-]{8,80}`); the full payload
  is kept in `payload`. Read: everyone signed in (RLS), `/news` = `NewsView` (department chips
  in story-count order, search, 30 at a time, plain text only, "Read full story" opens the
  source in a new tab). Menu: Knowledge group (`sideGroups()`), plus a Me-screen link for
  phones; page colour `news` (#b91c1c) and its own clay icon. The Manager's flat menu is
  unchanged on purpose. Connector side (not in this repo): `SYNC_PLAIN_NEWS=true` sends news
  that has no AI analysis yet (`ai_generated: false`; the AI key is not set there) for the last
  `PLAIN_NEWS_MAX_AGE_DAYS` (30); `digest` endpoint set to null (no digests in MV Connect).
- **Version 2.137** (same branch `knowledge-news`, no DB change): **Cloudflare R2 storage
  brought onto `main`.** It was built 2026-12-05 on branch `r2-storage-on-main` (commit
  cc1315e) and deployed, but never merged, so the 2026-12-14 deploys from `main` dropped it —
  11 chat/task files uploaded to R2 in between could not be opened until this. Owner,
  2026-12-05: "leave what already had in supabase all the new images files voice notes even
  some videos will come to r2 only" — files from before stay in Supabase (`chat-files`,
  `training-sop-files`) for good, never copied. Private bucket `mv-connect-files`, binding
  `FILES` (`wrangler.jsonc`). `src/server/storage.ts`: `prepareUpload` / `fileExists` /
  `fileLink` / `removeFiles` (pass `{ bucket: ATTACHMENT_BUCKET }` for Training/SOP
  attachments; R2 when the binding exists, else Supabase — Vercel and plain `next dev`
  unchanged). Opening looks in R2 first, then Supabase. R2 files go through `/api/blob?t=`
  with short signed tokens (`src/server/file-token.ts`, HMAC key derived from
  `SUPABASE_SECRET_KEY`); download links are on `FILES_ORIGIN` (the Worker's workers.dev
  address). Browser side: `uploadPrepared` (`src/lib/upload.ts`). **Any new upload or file
  link must go through these helpers, not `supabase.storage` directly** — and a deploy from a
  branch without them strands every R2 file again.
  Deployed with Version 2.136 on 2026-12-15 (Cloudflare version `5528f7c4`; undo point
  `17f77723`). **Building on this Windows PC:** Smart App Control blocks
  `@ast-grep/napi`'s native file, which `opennextjs-cloudflare` needs, so the build ran in
  WSL Ubuntu (Node 24 in `~/node24`, a fresh `git clone` of the branch + `.env.local`, `npm ci`,
  `npm run build:cloudflare`), `.open-next` copied back, then deployed from Windows with
  `OPEN_NEXT_DEPLOY=true npx wrangler deploy` (stops wrangler handing off to OpenNext, which
  only adds a cache step this project does not use — `open-next.config.ts` is the default).

- **Version 2.143** (branch `v2.143-whatsapp-chat-features`, migration 9200 — **apply it before
  merging**, the code writes its columns): WhatsApp-style chat extras (owner, 2026-12-17, from a
  WhatsApp vs MV Connect comparison). `conversations.admins_only` ("Only admins can send
  messages", switch in group info, `canSetAdminsOnly` / `canSendWhenAdminsOnly` in
  permissions.ts, enforced by `adminsOnlyBlocks` in `sendMessage`, `canPostInChat` (files,
  forwards) and `createPoll`; stats submissions are exempt); `conversations.pinned_message_*`
  (plain uuids, **no FK** — a second FK to `messages` would make embeds ambiguous, see 2.116;
  `pinChatMessage`, pinned bar under the chat header, Pin in the ⋯ menu, on a photo bundle and
  in the photo viewer); `conversation_members.marked_unread_at` ("Mark as unread" in the chat
  list ⋮ menu, cleared by `markRead`; `my_conversations()` gained `marked_unread`); reactions
  take any emoji (`message_reactions_emoji_check` widened, `isReactionEmoji`, "+" opens
  `EMOJI_GROUPS` in src/lib/emoji.ts). No DB: Esc closes what's open, then the chat; **bare
  `/messages` no longer opens MV Announcements by itself** (owner: "I don't want to open any
  msg" — replaces the 2026-12-03 auto-open; `MessagesHome` is a welcome panel with tips);
  ↓ jump button with a new-message count; "N unread messages" line; drafts per chat in
  localStorage (`src/lib/chat-draft.ts`, "Draft: …" in the list); `*bold* _italic_ ~strike~
```mono``` ` (`src/lib/chat-format.ts`); swipe right to reply, double-click for 👍, ↑ edits my
  last message (1 hour, same as Edit); voice-note speed 1/1.5/2×; Call button (`tel:`) in a DM from
  `loadPhoneOf` (employees.phone, read by the server); Docs tab and chat bubbles show the file
  type (`FileTypeIcon`, `docType()`). Esc/↑/double-click bring back some keyboard use after
  Version 2.57 — Esc was the owner's own ask. `loadConversation` and the group info page fall
  back if migration 9200's columns are missing (42703), so chats still open before it runs.

- **Version 2.144** (branch `v2.144-news-plus-chat`, no new migration): Version 2.143's own
  Cloudflare deploy (built from `main`) replaced the live build 1a4ed97e, which was Sidhartha's
  PR #241 (`knowledge-news`: Knowledge → News, R2 file storage, profile photos, chat alerts —
  migrations 9200–9600 already live) and had never been merged. Rolled Cloudflare back to
  1a4ed97e, then this branch = PR #241's code + 2.143 merged on top (chat-view.tsx: kept
  their R2 `uploadPrepared`, `personId` avatars and 1-hour edit window; ↑-to-edit follows it).
  **Standing rule (owner, 2026-12-17): before any deploy, check what is live (`npx wrangler
deployments list`) and whether it was built from code not on `main` (open PRs, other
  people's branches). Always build on top of the live build's code so nobody's work is
  removed** — never deploy `main` over a newer unmerged build.

## How to work in this repo

- Node 24. `npm run check` = lint + typecheck + format check + unit tests. `npm run test:e2e` =
  Playwright (builds the app). `npm run test:db` = pgTAP tests on the DEV project (no dev project
  currently exists — see "Current status" below — so this fails with a clear message telling you
  to fill in `SUPABASE_DB_URL`, rather than being silently skipped; it is therefore **not** part
  of `check:full`, so it won't block anyone until a dev project exists again). **`npm run
check:full` = `check` + `check:column-grants` + `test:e2e` — run this, not just `check`, before
  pushing** (the Version 2.95 incident — 3 PRs merged with CI red — happened specifically because
  `check` alone doesn't cover `test:e2e`; CI itself always runs all of these plus `check:column-grants`, so a
  green `check:full` locally should mean a green CI run).
- `npm run check:column-grants` fails if any column ever added to `employees`/`tool_accounts` has
  no matching `grant select (...) ... to authenticated` anywhere in `supabase/migrations/`, unless
  the migration also has a `-- no-authenticated-grant: <column>` comment marking it deliberately
  private. This is the exact rule two lines below ("a new column... must be granted"), now checked
  by CI instead of relying on memory — it already broke sign-in once (Version 2.36.2) when missed
  by hand.
- `npm run db:push:dev` applies migrations + fake seed to the dev project (refuses production).
- Reads: `createSessionClient()` (RLS). Writes: `src/server/*` services → zod → `permissions.ts`
  → `createServiceClient(actorId)` (sends `x-actor-employee-id`).
- On Windows, do NOT edit UTF-8 files with PowerShell `Get-Content`/`Set-Content` (it garbles
  Marathi/Hindi). Use the editor tools.
- **Deploying to Cloudflare from a throwaway `git worktree`** (the usual way, since the
  Cloudflare-only files — `wrangler.jsonc`, `scripts/build-cloudflare.mts`,
  `open-next.config.ts` — live only on the `spike-cloudflare-opennext` branch, never on
  `main`): **always `cp .env.local` into that worktree before `npm run
build:cloudflare`.** `.env.local` is git-ignored on purpose (golden rule 8) so a fresh
  worktree never has it; without it, `next build` bakes `undefined` into the client
  bundle's `NEXT_PUBLIC_SUPABASE_URL`/key, which looks completely healthy in every
  server-side check (curl, `wrangler tail`, SSR pages) and only crashes real signed-in
  visitors client-side. This caused a real production incident (Version 2.72) —
  confirm a deploy actually worked by reading the real Supabase URL back out of the
  deployed JS (`grep` on `.open-next/assets/_next/static/chunks/*.js`), not just "no
  errors in the logs."

## Decision log

Full list with reasons: [docs/decisions.md](docs/decisions.md). Key ones:

| Date       | Decision                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-15 | Phases 0 + 1 in one PR. Dev database = second free Supabase project `taskhub-dev` (no Docker).                                                |
| 2026-10-30 | AI defaults `claude-sonnet-5-5` / `claude-haiku-5-5` (brief's models). `OPENAI_MODEL` still open.                                             |
| 2026-10-15 | Language saved per person, not in URLs. No admin "hide message" for now. GitHub Actions checks on every PR.                                   |
| 2026-10-15 | "Team lead" = MEMBER with active `team_leads` rows (not a stored level). People are managed by FOUNDER/ADMIN/SYSTEM; MANAGER does not.        |
| 2026-10-15 | Membership removals use `removed_at` / `left_at`, never DELETE. Only `knowledge_chunks` and `push_subscriptions` may lose rows (server only). |
| 2026-10-15 | Priority: Low / Medium / High. `job_runs` unique per (job, run_key). Founders' Monday report cron `30 4 * * 1`.                               |
| 2026-10-15 | Next.js 16 uses `src/proxy.ts` (old `middleware`). Read `node_modules/next/dist/docs/` before writing Next.js code.                           |
| 2026-10-15 | Owner: sign-in = email + password set by admins (replaces Google + email link). Live on Vercel: taskhub-six-eta.vercel.app.                   |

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

- **SUPER_ADMIN → "Super Admin"** (Harsh Aade only): everything, everyone; the only one who can make
  or edit a Super Admin.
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
- **Messaging:** anyone can message anyone and create team groups; only ADMIN/MANAGER/FOUNDER post
  in "All staff – announcements".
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
  `SUPABASE_SECRET_KEY` on Vercel. `/api/health` says whether it works (never shows keys).

## Golden rules (never break)

1. Only five big bottom buttons (owner changed 2026-10-17, was four): **Home · Tasks · Messages ·
   Notes · Me**. Notes holds My Notes, the recorder and Reminders (routine).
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
8. No secrets in code, git, logs or chat. Keys only in `.env.local` (git-ignored) and Vercel env
   vars. Provide `.env.example`. Never ask the owner to paste a key into chat — say which env var
   to fill.
9. Plain words ("Mark done", "I'm blocked", "Need more time"). No jargon.
10. Accessible: 44px targets, labels, visible focus, colour never the only signal.
11. AI never acts silently on important things: AI-suggested tasks are suggestions the person
    confirms. Every AI call is logged.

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
