-- =============================================================================
-- MK TaskHub · 2600 · Start and end dates for projects and project tasks
-- Owner (2026-10-21): every level (project, task, sub task) has a start date and an end
-- date (sub tasks already use tasks.start_date / due_date). NOD is counted in the app.
-- =============================================================================

alter table public.projects
  add column start_date date,
  add column end_date date,
  add constraint projects_dates_check check (end_date is null or start_date is null or end_date >= start_date);

alter table public.project_tasks
  add column start_date date,
  add column end_date date,
  add constraint project_tasks_dates_check check (end_date is null or start_date is null or end_date >= start_date);
