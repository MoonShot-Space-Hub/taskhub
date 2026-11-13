-- =============================================================================
-- MV Connect · 4800 · Version 2.16: who has the app installed (owner, 2026-11-13)
-- The Super Admin's "Team usage" screen shows, per person: last sign-in, last active,
-- alerts on, and whether they use MV Connect as an installed app. Browsers don't tell a
-- website when it is installed, so the app records it itself: when someone opens it as
-- the installed app (home-screen / desktop app), the server notes the time.
-- =============================================================================

alter table public.employees
  add column app_installed_at timestamptz,     -- first time opened as the installed app
  add column app_last_opened_at timestamptz;   -- last time opened as the installed app

-- employees has column-level read rights (4000): new columns must be granted to be
-- readable by signed-in people (not secret: just dates).
grant select (app_installed_at, app_last_opened_at) on public.employees to authenticated;
