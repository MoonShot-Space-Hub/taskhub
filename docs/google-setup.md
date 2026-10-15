# Google setup (step by step)

Two separate things use Google:

1. **Google sign-in** ("Continue with Google"): needed now (Phase 1).
2. **Google Drive storage** for files: comes in Phase 4. Steps are listed at the end so you can
   prepare.

Do everything while signed in to Google as the company system account
(`malkansviewsubscription@gmail.com`), so the company, not a person, owns the setup.

## Part 1: Google sign-in

### 1. Create a Google Cloud project

1. Open [console.cloud.google.com](https://console.cloud.google.com).
2. At the top, click the project picker → **New project**. Name: `MK TaskHub`. Click **Create**.
3. Make sure `MK TaskHub` is selected in the project picker.

### 2. Set up the consent screen (what people see when they sign in)

1. Menu → **Google Auth Platform** → **Branding** (or "OAuth consent screen") → **Get started**.
2. App name: `MK TaskHub`. User support email: the system account. Click **Next**.
3. Audience: **External** (the team uses personal Gmail). Click **Next**.
4. Contact email: the system account. Agree and **Create**.
5. Under **Audience**, click **Publish app** so it is **In production**. (In "Testing" mode only
   listed test users can sign in, and connections expire after 7 days.) Sign-in only asks for
   name and email, so Google does not need to review the app.

### 3. Create the sign-in keys

1. **Google Auth Platform → Clients → Create client**.
2. Application type: **Web application**. Name: `MK TaskHub sign-in`.
3. **Authorised redirect URIs** → **Add URI** and paste the callback address from Supabase:
   Supabase → Authentication → Sign In / Providers → Google → "Callback URL (for OAuth)". It looks
   like `https://<project-ref>.supabase.co/auth/v1/callback`. Add one for each Supabase project
   (dev and production).
4. Click **Create**. Copy the **Client ID** and **Client secret**.

### 4. Give the keys to Supabase

In each Supabase project → **Authentication → Sign In / Providers → Google**: turn it on, paste the
Client ID and Client secret, **Save**.

Do not paste them anywhere else. (Only if you run Supabase on your own computer do they go into
`.env.local` as `SUPABASE_AUTH_GOOGLE_CLIENT_ID` / `SUPABASE_AUTH_GOOGLE_SECRET`.)

### 5. Try it

Open the app → **Continue with Google** → pick an account that is on the team list. Someone not on
the list sees "Ask your admin to add you".

## Part 2: Google Drive storage (Phase 4, prepare only)

1. In the same Google Cloud project: Menu → **APIs & Services → Library** → search **Google Drive
   API** → **Enable**.
2. **Google Auth Platform → Data Access → Add or remove scopes** → add
   `https://www.googleapis.com/auth/drive.file` (the app can only see files it created).
3. A second web client for Drive (`MK TaskHub Drive`) with the redirect URI that Phase 4 will tell
   you. Its keys go into Vercel as `GOOGLE_DRIVE_CLIENT_ID` / `GOOGLE_DRIVE_CLIENT_SECRET`.

Free Gmail accounts have **15 GB** shared between Gmail, Photos and Drive. The admin Storage page
(Phase 4) will show how much is used.
