# Supabase setup (step by step)

MK TaskHub uses **two** Supabase projects:

| Project       | Used for                                                          | Who changes it                                       |
| ------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| `taskhub-dev` | Building and testing. Holds only fake `@example.com` people.      | Developers, freely                                   |
| `taskhub`     | The real app. Real team, real tasks. Region: South Asia (Mumbai). | Only after the owner says OK to each database change |

## 1. Create the development project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Name: `taskhub-dev`. Region: **South Asia (Mumbai)**. Choose a strong database password and
   keep it in your password manager (you need it in step 2).
3. Wait about a minute until the project is ready.

## 2. Fill `.env.local` (on your computer only)

Copy `.env.example` to `.env.local`, then fill in from the **taskhub-dev** project:

| Setting                                | Where to find it                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | Project Settings → Data API → Project URL                                                                                            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key (`sb_publishable_…`)                                                                   |
| `SUPABASE_SECRET_KEY`                  | Project Settings → API Keys → Secret keys → reveal (`sb_secret_…`)                                                                   |
| `SUPABASE_DB_URL`                      | Click **Connect** (top of the dashboard) → Session pooler → copy the URI and replace `[YOUR-PASSWORD]` with the password from step 1 |

Never paste these into chat, email or GitHub.

## 3. Create the tables and fake people

```bash
npm run db:push:dev
```

This runs every file in `supabase/migrations/` and then `supabase/seed.sql` (fake people) on the
**development** project. The command refuses to run against the real project.

Then check the safety rules:

```bash
npm run test:db
```

## 4. Sign-in settings (do this in both projects)

In **Authentication**:

1. **Sign In / Providers → Email**: keep it on (this powers "Email me a sign-in link"). Sign-in
   links confirm the email by themselves; nobody ever sets a password.
2. **Sign In / Providers → Google**: turn on and paste the Client ID and Client secret from
   [google-setup.md](google-setup.md).
3. **URL Configuration**:
   - Site URL: `http://localhost:3000` for dev; the live address for production.
   - Redirect URLs: add `http://localhost:3000/auth/callback` (dev) or
     `https://<live address>/auth/callback` (production).
4. **Hooks → Before User Created**: choose **Postgres**, schema `public`, function
   `hook_before_user_created`, and enable it. This stops anyone who is not on the team list from
   even creating an account.

## 5. Email for sign-in links (production)

Supabase's built-in email sends only a few emails per hour, which is not enough for 43 people.
Before go-live, set up a sending service:

1. Create an account with an email service such as Resend or Brevo and verify the company domain.
2. In Supabase → **Authentication → Emails → SMTP Settings**, turn on custom SMTP and fill in the
   host, port, username and password the service gives you. Sender name: `MK TaskHub`.
3. Under **Rate limits**, raise "emails per hour" to about 100.
4. Optional: in **Emails → Templates → Magic Link**, change the subject to
   `Your MK TaskHub sign-in link`.

## 6. The real project (`taskhub`)

Database changes reach the real project **only after the owner approves them**:

```bash
npx supabase link --project-ref <ref the owner gives>
npx supabase db push
```

Never run `supabase/seed.sql` there. Add the real team with `npm run import:team` (with the real
project's keys in `.env.local` for that one run) or Admin → Import team from CSV.

## Recommended plan

Supabase's free plan pauses a project after a week without use and has small limits. Move the
real project to the **Pro** plan before go-live.
