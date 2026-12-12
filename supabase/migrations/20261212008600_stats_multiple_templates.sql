-- =============================================================================
-- MK TaskHub · 8600 · MV Stats: several named templates per team
--
-- Owner, 2026-12-12: a team's HOD sets up more than one reporting template (e.g.
-- "Daily Calls" and "Events"), each with its own name and fields; an employee picks
-- which one they're submitting when they tap "Submit Stats", and Home / Excel analyse
-- each template separately.
--
--   * stats_templates.team_id was `unique` (one template per team) — that rule goes.
--     Every submission already records its own template_id, so nothing about past
--     submissions changes: each team's existing template simply becomes the first
--     of its list.
--   * archived_at: a template is never deleted (golden rule 3) — archiving hides it
--     from "Submit Stats" and the template list; its past numbers stay readable.
--
-- Row rules are unchanged: a template is still visible to its team / HOD / company
-- view by team_id, exactly as before.
-- =============================================================================

alter table public.stats_templates drop constraint stats_templates_team_id_key;

create index stats_templates_team_idx on public.stats_templates (team_id, created_at);

alter table public.stats_templates add column archived_at timestamptz;
