# TaskHub

A team project tracker: create projects, plan tasks on a drag-and-drop board, assign them to teammates with due dates and priorities, and see where everything stands on the dashboard.

Built with Next.js 16, Tailwind CSS 4 and Supabase (Postgres + Auth).

## Features

- **Projects + task board**: To do / In progress / Done columns with drag and drop
- **Assignments**: assignee, due date, priority, overdue highlighting, filter by person
- **Teams**: sign up with email + password, create a team, invite teammates by email, switch between teams
- **Dashboard**: open / in-progress / overdue counts, your tasks, project progress and workload per person

Every table is protected by Postgres row-level security, so people only see data from their own teams.

## Setup

1. **Create a Supabase project** (free) at [supabase.com](https://supabase.com).
2. **Create the database**: in the Supabase dashboard open **SQL Editor → New query**, paste the contents of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and click **Run**.
3. **Add your keys**: copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API).
4. **Set the redirect URL**: in **Authentication → URL Configuration**, set the Site URL to `http://localhost:3000` (and later your live URL), and add `http://localhost:3000/auth/confirm` to the redirect URLs.
5. **Run it**:

   ```bash
   npm install
   npm run dev
   ```

   Open http://localhost:3000, sign up, and create your team.

## Inviting teammates

On the **Team** page, enter a teammate's email. When they sign up (or log in) with that email, they join your team automatically.

## Project structure

```
src/
  app/
    (auth)/          login and sign-up pages
    (app)/           signed-in pages: dashboard, projects, board, team
    actions/         server actions (all writes go through these)
    auth/confirm/    email confirmation link handler
    onboarding/      create your first team
  components/        shared UI
  lib/
    data.ts          server-side reads (data access layer)
    supabase/        Supabase clients
  proxy.ts           session refresh + login redirect
supabase/migrations/ database schema and security policies
```
