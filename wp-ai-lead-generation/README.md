# WhatsApp AI – Lead Generation

Lead dashboard and scoring engine for the WhatsApp AI team. It sits next to the existing bot and turns every chat into a scored, exportable lead.

```
WhatsApp number ──► WATI ──► (no human reply) ──► n8n AI agent ──► Supabase
                     └──── webhook (always, even if n8n is down) ──► this API ──► wati_messages
                                                                     │  mkv_users, mkv_messages, mkv_requests
                                                                     │  people, enrollments, programs
                                                                     ▼
                         ┌──────────── this repo ────────────┐
                         │ backend (FastAPI, Python)         │
                         │  • sync bot users → leads         │
                         │  • check: already our student?    │
                         │  • NLP intent + buying signals    │
                         │  • ML model learns from the team  │
                         │  • import / export leads          │
                         │ frontend (React dashboard)        │
                         └───────────────────────────────────┘
```

The bot's own tables are only **read**. Everything this system writes goes into two new tables, `leads` and `lead_imports`.

## What it does

| Feature | How |
|---|---|
| **Dashboard** | WhatsApp users, enrolled students, open prospects, conversions, hot/warm/cold split, new leads per day, prospects and students by program |
| **Lead list** | Search and filter by temperature, intent, program, status, source, and student vs new lead. Click a lead for the full chat, the reasons behind its score, and team actions |
| **Import** | Upload CSV/Excel. Every row is checked first: **new lead**, **already our student** (with the courses they bought), **already in leads**, duplicate or invalid. Nothing is saved until you confirm |
| **Export** | Any filtered view (including a date range) → Excel or CSV. **Daily sheets** page: one Excel file per finished day (India time) |
| **Auto-sync** | Every minute a Supabase pg_cron job (`lead-desk-sync`) turns new WhatsApp users into leads, re-checks everyone against enrollments, and marks leads that bought a course **Converted**. Chats are scored by the API when the dashboard opens and a lead is new or has chatted since its last score, plus a nightly cron |
| **AI scoring** | NLP + ML → hot / warm / cold, with an explanation for every point |

## How scoring works

1. **Intent (NLP).** Each chat is read in English, Hinglish and some Devanagari. Chats asking for a missing link, a recording, a login or a refund come from **existing customers**. They are tagged `support` / `refund` / `complaint` and capped at a low score, so they never show up as hot leads.
2. **Buying signals (NLP).** Points are added for asking how to pay (+20), wanting to join (+18), asking fees (+12), asking for a call (+12), capital ≥ ₹1 lakh (+15), a counsellor meeting booked with the AI agent (+20), recent activity and engagement. Points are removed for no money (−20), not interested (−30), wanting it free (−12), calling it fraud (−15), or seeming under 18 (−10).
3. **Rating.** Score ≥ 65 → **hot**, 40–64 → **warm**, < 40 → **cold**. Imported leads with no chat stay *not chatted yet*.
4. **Learning (ML), with weak supervision.** We have hundreds of chats but few known outcomes, so labels are built instead of waited for ([`backend/app/weak.py`](backend/app/weak.py)). The NLP signals, the old AI bot's ratings and known outcomes (purchases, team ratings, 👍 Real lead / 👎 Not a lead) each vote buyer / not buyer on every chat. A class-conditional Dawid-Skene label model, as in [Snorkel](https://github.com/snorkel-team/snorkel), learns how each voter behaves and combines the votes. Known outcomes always win.
5. **Model selection.** [`model.py`](backend/app/model.py) trains three candidates (TF-IDF character n-gram logistic regression on the chat text plus signals, gradient-boosted trees on the signals, and a blend) and compares them with 5-fold cross-validation. With 10+ real outcomes the best ranker of real buyers is kept; before that the blend is used. The result is each lead's **AI chance to buy**. It nudges the rules score by at most ±`ML_MAX_POINTS` (default 12), so the rules keep their meaning (hot = ready to buy). It can never promote a customer / support chat. Before a new model goes live, its hot-lead count is compared with rules only; a model that would more than double it is not deployed. The model retrains nightly and is stored in `lead_models`.

6. **AI chat summaries (optional).** With `ANTHROPIC_API_KEY` set on the API, Claude ([`backend/app/ai_summary.py`](backend/app/ai_summary.py)) reads each chat that has new messages and returns a fixed-shape note: summary, what they want, stage, programs, objections, urgency and next step. It runs every minute from Supabase (job `ai-summaries`). Only message text is sent, with phone numbers, emails and payment IDs masked. The stage is also a voter in step 4. The model and effort are set with `AI_SUMMARY_MODEL` (default `claude-opus-5-5`) and `AI_SUMMARY_EFFORT` (default `low`).

The rules live in [`backend/app/nlp.py`](backend/app/nlp.py), one list per signal, so they're easy to tune.

## Project layout

```
supabase/migrations/   SQL for the new tables + functions (already applied to the project)
backend/app/
  main.py              API routes
  nlp.py               intent, signals, score, program detection
  model.py             trainable classifier
  scoring.py           sync + score job (runs on a timer)
  importer.py          CSV / Excel parsing
  repo.py              all SQL (parameterised)
  auth.py              Supabase login + team email allow-list
backend/tests/         pytest suite (NLP, ML, importer, API)
frontend/src/          React + Vite + Tailwind dashboard
```

## Run locally

**Backend** (Python 3.12+):

```bash
cd backend
cp .env.example .env        # fill in DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAILS
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend** (Node 20+):

```bash
cd frontend
cp .env.example .env.local  # fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev                 # http://localhost:5173
```

**Tests:** `cd backend && pytest`

## First-time setup

1. **Database:** the migrations in `supabase/migrations/` are already applied. For a new project, run them in order in the Supabase SQL editor.
2. **Team logins:** Supabase dashboard → Authentication → Users → *Add user* for each team member. Add the same emails to `ADMIN_EMAILS`. Turn off public sign-ups (Authentication → Providers → Email → *Allow new users to sign up*). The allow-list protects the data either way.
3. **Deploy:** see *Deploy on Vercel* below. Or run `backend/Dockerfile` on any container host.

## Deploy on Vercel

Create **two Vercel projects from this one GitHub repo**: Vercel → *Add New → Project* → import `wp-ai-lead-generation`, done twice.

### 1. API project
| Setting | Value |
|---|---|
| Project name | `wp-ai-lead-api` |
| Root Directory | `backend` |
| Framework preset | FastAPI (auto-detected from `index.py`) |

Environment variables (Settings → Environment Variables):

| Name | Value |
|---|---|
| `DATABASE_URL` | Supabase → Connect → **Transaction pooler** string (port **6543**). Secret |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase publishable / anon key |
| `ADMIN_EMAILS` | team emails, comma-separated |
| `CORS_ORIGINS` | the dashboard URL from step 2, e.g. `https://wp-ai-lead-dashboard.vercel.app` |
| `CRON_SECRET` | any random 16+ character string |
| `WATI_WEBHOOK_SECRET` | any random 24+ character string; it becomes part of the WATI webhook URL (see below) |

Deploy, then open `https://<api-url>/api/health` and check it shows `"database": true`.

### 2. Dashboard project
| Setting | Value |
|---|---|
| Project name | `wp-ai-lead-dashboard` |
| Root Directory | `frontend` |
| Framework preset | Vite |

| Name | Value |
|---|---|
| `VITE_API_URL` | the API URL from step 1, e.g. `https://wp-ai-lead-api.vercel.app` |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable / anon key |

After the dashboard deploys, make sure its URL is in the API's `CORS_ORIGINS` (redeploy the API if you changed it).

### 3. WATI webhook (leads without n8n)
WATI sends every WhatsApp message straight to the API, so leads are saved even when n8n is down. n8n keeps replying as before.

WATI → *Integrations → Webhooks → Add webhook*:
- **URL:** `https://<api-url>/api/webhooks/wati/<WATI_WEBHOOK_SECRET>`
- **Events:** *Message received* (and, optionally, *Session message sent* / *Template message sent* to keep replies in the chat view)
- Leave n8n's existing webhook as it is.

Messages land in `wati_messages`; the every-minute sync turns new numbers into leads. A message that n8n also saved is counted once.

**Past chats:** if messages were missed (e.g. n8n was down before the webhook existed), add `WATI_API_URL` (the *API Endpoint* on WATI → API Docs, e.g. `https://live-mt-server.wati.io/123456`) and `WATI_API_TOKEN` (the access token on the same page) to the API project, then use **Import → Fetch past chats from WATI**. It reads WATI's contacts and message history from a start date up to where the webhook took over, staying under WATI's 10-requests-per-10-seconds limit.

### How it behaves on Vercel
- **No always-on timer.** Scoring runs when someone opens the dashboard and the scores are more than `STALE_MINUTES` (10) old, and every night at 02:00 IST through Vercel Cron (`backend/vercel.json`). On the Pro plan you can change the cron to `*/15 * * * *`.
- **Trained ML models are stored in the database** (`lead_models` table), because Vercel has no persistent disk. Every instance picks up the newest model automatically.
- **Only one scoring run at a time** across all instances, enforced by a lease lock in `lead_job_locks`.
- **Uploads are limited to 4 MB** (Vercel rejects request bodies over 4.5 MB). Split bigger sheets or save them as .xlsx.
- The Python bundle (numpy, scipy, scikit-learn) is about 250 MB, under Vercel's 500 MB function limit.

## Making changes

Every change goes on its own branch as a pull request, with an entry in [CHANGELOG.md](CHANGELOG.md). Nothing is merged to `main` (which deploys live on Vercel), and no migration is applied to Supabase, until the owner approves the PR. Vercel builds a preview for each PR branch.

## Security

- The new tables have RLS on and no grants for `anon` / `authenticated`, so the public Supabase key can't read leads. Only the backend (direct Postgres connection) can.
- Every API route except `/api/health` (and the secret-protected webhook and cron routes) needs a Supabase login **and** a team role:
  - **admin**: an email on `ADMIN_EMAILS`, or an active admin in `team_members` (Team page).
  - **support**: an active support member. Support can work leads and calls; imports, downloads, AI training, the WATI fetch and the Team page answer 403 for them.
- Team members get an invite email and set their own password (`SUPABASE_SERVICE_ROLE_KEY` on the API). For the invite and "Forgot password?" links to work, add the dashboard URL in Supabase → Authentication → URL Configuration (Site URL and Redirect URLs).
- Scores update with the dashboard's **Refresh** button and every day at 7:00 AM IST (Vercel cron `30 1 * * *`). Set `STALE_MINUTES` to re-score automatically when data is older than that.
- `DATABASE_URL` is a secret. Never put it in the frontend or commit it.
- CSV export escapes cells starting with `= + - @` to block spreadsheet formula injection.
