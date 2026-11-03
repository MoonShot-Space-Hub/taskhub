# MV Connect (was MK TaskHub)

Malkansview's work app: simple tasks, team messages and AI help, in English, मराठी and हिन्दी.
It works on phones and computers and can be installed like an app.

> Building it happens in phases. See [CLAUDE.md](CLAUDE.md) for the full plan and the current
> phase. Decisions are listed in [docs/decisions.md](docs/decisions.md).

## What is ready

| Phase   | What                                                                                                                                                               | Status      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| 0       | App setup, design (colours, rubber-stamp status), three languages, tests                                                                                           | Done        |
| 1       | Database with all tables and safety rules, sign-in (email + password from an admin), people, teams, access levels, team CSV import, admin People screen, 4-tab app | Done        |
| 2       | Tasks, "need more time" approvals, a dashboard for each role                                                                                                       | Done        |
| 3       | Messages (direct, team groups, announcements, custom groups), "ask another team"                                                                                   | Done        |
| 5       | Alerts: bell list, phone/computer alerts, number on the app icon, install the app on the home screen                                                               | Done        |
| +       | Steps inside a task, repeating tasks, chat reply / @mention / 👍                                                                                                   | Done        |
| +       | My routine (daily / weekly / monthly), reminders, meetings, calendar                                                                                               | Done        |
| 1.1     | Fixes: chat catches up after sleep + older messages, no 1,000-row cut-off, safer daily jobs, calmer live refresh, bigger tap targets                               | Done        |
| 1.2     | Tasks as Board (drag to change status) or Table (sortable); photos and PDFs on tasks; one Activity timeline in a task                                              | Done        |
| 4, 6–10 | Files, AI, reports, launch                                                                                                                                         | Coming next |

## Run it on your computer

You need **Node.js 24** and **Git**. Then, in a terminal inside this folder:

1. Install the parts the app needs:
   ```bash
   npm install
   ```
2. Create your settings file: copy `.env.example` to `.env.local` and fill in the values for the
   **development** Supabase project. [docs/supabase-setup.md](docs/supabase-setup.md) explains
   where to find each one. Never put keys anywhere else.
3. Put the database in place (development project only):
   ```bash
   npm run db:push:dev
   ```
4. Start the app and open http://localhost:3000:
   ```bash
   npm run dev
   ```

The fake sample people (all `@example.com`) come from `supabase/seed.sql` and exist only in the
development project.

## Adding the real team

The real team list stays on your computer in `data/private/team_access.csv`. That folder is never
uploaded to GitHub.

- **In the app:** Me → Admin → _Import team from CSV_. You see every change before anything is saved.
- **From the terminal:** `npm run import:team` (uses the project in `.env.local`, shows a preview
  and asks you to type `yes`).

Columns: `employee_id, name, email, department, extra_departments, access_level, reports_to, notes`.
`extra_departments` can list several teams (`Ads + Sales`). `access_level` is one of Founder,
Manager, Admin, Team lead, Member, System. Nobody is ever removed by an import.

## Phone alerts (one-time setup)

1. Make the keys once: `npx web-push generate-vapid-keys`.
2. In Vercel → Project → Settings → Environment Variables add `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (e.g. `mailto:malkansviewsubscription@gmail.com`),
   then redeploy. https://taskhub-six-eta.vercel.app/api/health should show `"phoneAlerts":"ok"`.
3. Each person: **Me → Phone alerts → Turn on alerts**. On iPhone, first add the app to the
   home screen (Share → Add to Home Screen) and open it from there.

## Reminders timer (one-time setup)

1. `CRON_SECRET` is in `.env.local` (and in `data/private/vapid-keys-for-vercel.txt`). Add the same
   value in Vercel → Settings → Environment Variables → `CRON_SECRET`, then redeploy.
2. It is already saved in Supabase (`npm run set-cron-secret` does it again if you change it).
3. https://taskhub-six-eta.vercel.app/api/health should show `"timer":"ok"`.

## Checks

| Command             | What it checks                                                  |
| ------------------- | --------------------------------------------------------------- |
| `npm run lint`      | Code style mistakes                                             |
| `npm run typecheck` | Type errors                                                     |
| `npm test`          | Unit tests (permissions, India dates, CSV import, translations) |
| `npm run test:e2e`  | Real-browser tests on phone and desktop sizes                   |
| `npm run test:db`   | Database rule tests on the development project                  |

GitHub runs lint, typecheck, unit and browser tests on every pull request.

## Golden rules (short)

Four bottom buttons · a task needs only What, Who and By when · nothing is ever deleted ·
permissions are checked by the server **and** the database · every task change is recorded ·
English, मराठी, हिन्दी · India time · no keys in code or chat · plain words · big, accessible
buttons · AI suggests, people confirm.

## More documentation

- [docs/supabase-setup.md](docs/supabase-setup.md): database projects, sign-in settings, email
- [docs/google-setup.md](docs/google-setup.md): Google sign-in (and later Google Drive)
- [docs/power-bi.md](docs/power-bi.md): read-only reports for Power BI
- [docs/decisions.md](docs/decisions.md): decision log
