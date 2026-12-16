# Changelog

Every change to the lead system is listed here, newest first.

**How changes are made (from 16 Nov 2026):** each change goes on its own branch as a pull request. Nothing is merged to `main` (which Vercel deploys live), and no database migration is applied to Supabase, until the owner approves the PR. Each PR adds its entry here.

Each entry lists the PR, what changed for the team, and any database migration it includes.

---

## Unreleased

- **WhatsApp call-booking bot:**
  - When someone asks for a call, our system replies through WATI and asks for full name, what the call is about, program (new-course calls), day and time.
  - The booking lands on the Calls page with all answers ("WhatsApp booking"). The customer never picks a team member.
  - STOP cancels. A wrong answer is asked once, then the bot steps back.
  - It never starts if a team member replied in the last 30 minutes or they booked in the last 24 hours.
  - `CALL_BOT_MODE` = off / test (only `CALL_BOT_TEST_NUMBERS`) / on. Sending needs `WATI_SEND_TOKEN` (`conversationsv3:write`).
  - Also fixed: button and list taps from WATI's menu are now saved with the chosen option instead of an empty message.
  - Migration: `20261119000400_call_booking_bot.sql`.

- **Team logins with roles:**
  - **Admin** (`ADMIN_EMAILS`, or made admin on the Team page) can do everything.
  - **Support** sees Dashboard, Leads, Calls, Students and Daily sheets, and can update leads and calls. Support has no Import, downloads, AI training, WATI fetch or Team page; the API enforces this, not just the menu.
  - New **Team** page: add people, send invite emails (they set their own password), change roles, remove access.
  - The login page gets **Forgot password?**.
  - Migration: `20261119000300_team_members.sql`.
- **Refresh button + 7:00 AM daily update:** scores update when someone presses **↻ Refresh** on the Dashboard, and every day at 7:00 AM IST (the Vercel cron moves from 02:00). Opening a page no longer re-scores (`STALE_MINUTES` now defaults to 0). New WhatsApp leads still appear within a minute.

- **More customer phrases:** "paid using Google Pay", "money paid proof", "class liye the", "box abhi tak nahi aaya", "issue with Diwali offer" and "paisa chala gaya" now mark an existing customer. These were 3 paying customers the AI review found counted as hot leads. (No database change.)

- **AI model nudges, rules decide:**
  - The AI's "chance to buy" now moves the rules score by at most ±12 points (`ML_MAX_POINTS`) instead of a 50/50 blend. With the blend, "asked about fees" (a real-buyer signal) turned 130 new leads hot; the rules keep hot for people ready to pay.
  - A second safety check compares hot leads with and without a new model and doesn't deploy one that would more than double them.
  - `ML_WEIGHT` is replaced by `ML_MAX_POINTS`. (No database change.)

- **Fix: AI model read customer chats backwards.**
  - On its first run on real chats, the label model learned the "existing customer" signal backwards. Customers often also ask about fees and dates, so it treated them as buyers, and 133 new leads came out hot. That model was rolled back.
  - Now customer chats are a fixed rule (never a new buyer) rather than a vote, and voters are learned on prospects only.
  - Each voter must be "better than random" (Snorkel's assumption).
  - A **safety check** refuses to deploy a model whose labels look unreliable.
  - Deleting a model now unloads it everywhere, so rollback works without a redeploy.
  - (No database change.)

- **AI chat summaries (Claude):**
  - Claude reads each chat (English / Hinglish / Hindi) and writes a short note: summary, what they want, stage (trying to pay / ready to buy / interested / just browsing / existing customer / not interested / spam), programs, objections, urgency and the suggested next step.
  - The note shows in the lead panel, with an "AI: …" tag on the Leads list. Claude's verdict is also one more voter for the AI model.
  - Runs on the server every minute for chats with new messages. It's off until `ANTHROPIC_API_KEY` is set.
  - Only message text is sent: names are never sent, and phone numbers, emails and payment IDs are masked.
  - Migration: `20261119000200_ai_summaries.sql` (`leads.ai_summary`, `ai_summary_at`, `ai_model`; job `ai-summaries`).

- **Smarter AI model (weak supervision):**
  - The AI now learns from all chats instead of waiting for 30 team ratings. The NLP signals, the old AI bot's ratings and every known outcome (purchase, team rating, new 👍 Real lead / 👎 Not a lead buttons) "vote" on each chat. A label model (Dawid-Skene, as in the open-source Snorkel project) learns how much to trust each vote and combines them.
  - Three models are trained and compared on held-out chats (text + signals logistic regression, gradient-boosted trees, blend). The blend is used until there are 10+ real outcomes; after that the model that ranks real buyers best is chosen.
  - Every lead gets an **AI chance to buy**, shown in the lead panel and as an "AI %" column. It's blended with the rules score.
  - The model retrains every night. The AI scoring page shows the models compared and what the AI learns from.
  - Migration: `20261119000100_ml_buyer_model.sql` (`leads.buy_probability`, `leads.team_label*`; `leads_apply_scores` stores the probability).

- **Calls page:** one to-do list of everyone who asked for a call. It combines call bookings made with the WhatsApp AI bot and chats where people wrote "call me". New requests are added automatically after every scoring run, with one row per person (repeat requests are merged in and counted).
  - The team can set status (To call / Scheduled / No answer / Done / Not needed), assign an owner, set a call time and add notes.
  - One-click Call and WhatsApp buttons; clicking the name opens the lead's chat.
  - Marking a call Done, Scheduled or No answer moves a brand-new lead to *Contacted*.
  - Migration: `20261119000000_lead_calls.sql` (table `lead_calls`, function `calls_refresh()`).

- **Scoring reads receipts and photo captions:** payment receipts sent as a PDF ("Receipt pay_… (Paid).pdf") and text written under a photo ("We have paid Rs 499…") are now read, so those people are tagged as customers too. "Book received" also counts. (No database change.)

- **Paid customers are not leads:**
  - Chats that show the person already paid or registered are now tagged *Customer / support*, scored cold, and kept out of *New leads*. Examples: a payment receipt, "I have paid", "already booked my ticket", "money deducted but no confirmation", our own registration or reminder messages pasted back, and asking for the Zoom link, community link or a missed recording.
  - People whose **payment is failing** ("payment nahi ho raha", "no payment link after scanning QR", "payment was not deducted") are now scored as hot buyers.
  - WATI menu buttons (e.g. "Courses & more questions – Fees, programs…") are no longer read as the person asking about fees. "Zoom & recordings", "Login & password" and "Order / delivery" mark an existing customer.
  - Leads page tabs are now *All / New leads / Customers / support / Existing students*. Daily sheets and the Excel files show customers separately.
  - (No database change. Scores update on the next scoring run.)

- **WATI fetch runs on the server:** while a fetch is active, Supabase calls the API every 30 s (pg_cron + pg_net) to do the next step, so it finishes even with every browser tab closed. The call is checked with a secret stored only in the database; nothing to add in Vercel. The dashboard panel still shows progress. Migration: `20261118000300_backfill_cron.sql` (pg_net, `private.job_settings`, `wati_backfill_tick()`, job `wati-backfill`).

- **WATI fetch does dashboard leads first:** chats are downloaded first for people who are already leads added in the fetch period, then other leads, then everyone else (mostly contacts who only received broadcasts). The leads the team is looking at get their chats and scores within minutes instead of hours. (No database change.)

- **WATI fetch keeps going on its own:** the Import page retries automatically when a step is slow or fails (up to 30 times, waiting a little longer each time), so nobody has to press Continue. Only a refused token stops it. Steps are shorter (25 s) so a slow WATI page still fits Vercel's 2-minute limit, a retried call can't overlap one still running, and for each number it stops reading older pages once it is past the start date. (No database change.)

- **WATI fetch works with newer tokens:** when WATI refuses the older v1 API (as it does for scoped personal access tokens), the fetch now tries WATI's v3 API, then remembers whichever works. If every endpoint is refused, the panel shows WATI's own reply for each one, so the missing permission is visible. (No database change.)

- **Fetch past chats from WATI:** new box on the Import page pulls WhatsApp chats from WATI's API for a period that was not saved (e.g. 13–18 Nov 2026, when n8n was down and the webhook did not exist yet). People who messaged us in that period become leads with their chats. Needs `WATI_API_URL` and `WATI_API_TOKEN` on the API. Migration: `20261118000200_wati_backfill.sql` (run + queue tables).

- **Only people who message us become leads:** a number we only sent messages to (team replies, template broadcasts) no longer becomes a new lead from the WATI webhook. Their messages still show in the chat view once they reply. Leads already created stay as they are. Migration: `20261118000100_inbound_leads.sql`.

- **Leads without n8n:** WATI can now send every WhatsApp message straight to the API (`POST /api/webhooks/wati/<secret>`). Messages are saved in a new `wati_messages` table, and the every-minute sync turns new numbers into leads even when n8n is down. Scoring and the chat view use both sources; a message n8n also saved is counted once. Needs `WATI_WEBHOOK_SECRET` on the API and the webhook added in WATI. Migration: `20261118000000_wati_messages.sql`.

- **Faster every-minute sync:** the minute job now takes milliseconds instead of about 3 seconds, so it puts far less load on the database. Results are the same: who is a student, their courses, and who is converted. Migration: `20261116000800_faster_sync.sql` (rewrites `leads_refresh()`).

- **Leads every minute:** a job inside Supabase (pg_cron) adds new WhatsApp users to leads and re-checks students every minute. New and freshly-chatted leads are scored automatically the next time the dashboard or lead list is opened.
- **Sort and filter by date:** Leads page can sort by date added or last message (newest or oldest first) and filter by *Added from / to*. The table shows the date each lead was added.
- **Excel downloads:** *Download as Excel* on the Leads page (follows the filters, including dates). New **Daily sheets** page: one Excel sheet per finished day (India time) plus a date-range download. Each file has a *Leads* sheet and a *By day* summary.
- Migration: `20261116000700_minute_sync.sql` (installs pg_cron, adds `leads_sync_tick()`, schedules job `lead-desk-sync` every minute and a daily clean-up of the job log).

- **Change tracking:** added this changelog and a pull-request template; changes now go through a PR and are merged only after approval. (No database change.)

---

## 2026-11-16 — First release

These went live before the PR process existed. They are listed here so there is a full record.

### Students (existing users) — `622a7eb`, `febf80e`
- New **Students** page: search all 5,299 students and their 11,544 course purchases.
- **Add student** form and **Import students** (CSV/Excel) with a preview: new student / existing student with a new course / already recorded.
- A lead whose number is added as a student automatically becomes **Existing student** and **Converted**.
- **Leads** page: *All / New leads / Existing students* tabs and a "New or existing" tag on every lead.
- The old People-sheet import (`import_people_sheet`) now **keeps** students added from the dashboard instead of deleting them.
- Migrations: `20261116000500_students.sql`, `20261116000600_keep_desk_students.sql`

### Scoring fixes from real chats — `9ea647b`
- Phone numbers are no longer read as "capital" (e.g. 930520121 was scored as ₹930 crore).
- "capital nhi hai", "I have no money" now count as *no money*.
- "I have purchased your course…", "course liya tha, link bhej dijiye" are now *support* (existing customer), not new leads.
- Chats with lots of messages but no buying signal can no longer be *warm/hot*.

### Hosting on Vercel — `d26de63`, `c57261c`, `8c638a5`, `6602e55`
- API runs on Vercel (serverless): nightly re-score at 02:00 IST plus automatic refresh when the dashboard is opened and scores are older than 10 minutes.
- Trained ML model stored in the database (`lead_models`), scoring lock in `lead_job_locks`.
- Separate database login **`leadgen_api`** for the API (least privilege; the main `postgres` password used by n8n is untouched).
- Dashboard shows which settings are missing instead of a blank page.
- Migrations: `20261116000300_lead_models.sql`, `20261116000400_leadgen_api_role.sql`

### Lead system — `5a26820`
- `leads` and `lead_imports` tables; WhatsApp bot users synced into leads and checked against enrollments.
- NLP scoring (English / Hinglish / Hindi): intent (sales / support / refund / complaint) + buying signals → hot / warm / cold with reasons.
- Trainable ML model that learns from the team's ratings.
- Dashboard: stats, lead list with filters and chat view, CSV export, lead import with student check, AI scoring page.
- Migrations: `20261116000000_lead_system.sql`, `20261116000100_lead_intent.sql`, `20261116000200_dashboard_intent.sql`

### Database security (Supabase audit, applied directly)
- Removed all `anon` / `authenticated` access to tables and functions in `public`; RLS turned on for `n8n_chat_histories`; index added on `n8n_chat_histories (session_id, id)`.
- Migration (applied via Supabase, not in this repo): `lock_down_public_api_access`
