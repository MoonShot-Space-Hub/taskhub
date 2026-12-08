-- =============================================================================
-- MV Connect · 8100 · Saved people-groups for Trainings
--
-- Owner, 2026-12-08: "im not able to create group yet... for traning" — confirmed
-- (asked directly): save a named set of people once (e.g. "Sales Team Leads"),
-- then pick that whole group again on this or future trainings, instead of
-- re-selecting each person every time.
--
-- `people_groups` + `people_group_members` are a reusable named set of
-- individual employees — a selection-time convenience only. Picking a saved
-- group in the training editor just merges its members into that training's
-- own `training_people` rows (migration 8000); nothing here is itself read as
-- part of a training's audience. Never read through RLS — only the AI &
-- Automation team / Super Admin ever touch this (the same people who manage
-- Trainings/SOPs/Tools), always through the service-role client
-- (src/server/people-groups.ts), gated by the same `canEditTraining` check
-- every other training write already uses. Soft-removed, never a real DELETE,
-- same as every other table in this app.
-- =============================================================================

create table public.people_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id)
);
create unique index people_groups_live_name
  on public.people_groups (lower(name)) where removed_at is null;
select public.protect_from_delete('public.people_groups');

alter table public.people_groups enable row level security;

create table public.people_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.people_groups (id),
  employee_id uuid not null references public.employees (id),
  added_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id)
);
create unique index people_group_members_live
  on public.people_group_members (group_id, employee_id) where removed_at is null;
create index people_group_members_group_idx
  on public.people_group_members (group_id) where removed_at is null;
select public.protect_from_delete('public.people_group_members');

alter table public.people_group_members enable row level security;
