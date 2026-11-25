-- =============================================================================
-- MK TaskHub · 5800 · Fix: grant home_access_level to authenticated (owner, 2026-11-25)
-- Migration 5700 added employees.home_access_level but never granted it to
-- authenticated, breaking every sign-in (getCurrentEmployee()'s select lists this
-- column, and Postgres refuses the whole select with "permission denied for table
-- employees" when any listed column lacks a grant) — exactly the rule this project
-- already has: a new column on employees must be granted in its own migration.
-- =============================================================================

grant select (home_access_level) on public.employees to authenticated;
