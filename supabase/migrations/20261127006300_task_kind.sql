-- =============================================================================
-- MK TaskHub · 6300 · Task vs Record on the Manager's team-assign form
-- Owner (2026-11-27): "2 option type or record like that" — the Manager's
-- simplified "assign a task to a team" form (Version 2.55) gets a two-way tag,
-- Task or Record, so the team can tell at a glance whether something needs doing
-- or is just being recorded/shared. Purely a label: does not change
-- assignTaskToTeam()'s HOD/watcher logic, and every other way of making a task
-- (regular Add task, project tasks, sub tasks, message/request conversions) keeps
-- defaulting to 'task' unchanged. No grant needed: tasks already has a blanket
-- `grant select on all tables in schema public to authenticated`
-- (20261015000600_privileges_and_reporting.sql) and is not one of the
-- restricted-column tables (employees, tool_accounts).
-- =============================================================================

create type public.task_kind as enum ('task', 'record');

alter table public.tasks
  add column kind public.task_kind not null default 'task';
