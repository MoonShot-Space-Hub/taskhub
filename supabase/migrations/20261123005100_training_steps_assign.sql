-- =============================================================================
-- MV Connect · 5100 · Version 2.21: trainings people can follow and finish
-- Owner (2026-11-23): make trainings easy to give and to follow.
--   * One simple template on every training: problem (5000) · what you need · steps as
--     cards (text + optional picture) · common mistakes · "you're done when".
--     Steps are a small JSON list on the training (cleaned by trainingStepsSchema on the
--     server); pictures live next to the PDF under trainings/<id>/steps/ in "chat-files".
--   * training_assignments: a training given to a department or a person, with an
--     optional "finish by" date. Taken back with removed_at, never deleted.
--   * training_completions: who tapped "I've completed it", and on which version.
--   * Writes only through the server (AI Automation team + Super Admin assign; each
--     person completes their own). Signed-in sessions only read.
-- =============================================================================

alter table public.trainings
  add column needs text not null default '' check (char_length(needs) <= 3000),
  add column mistakes text not null default '' check (char_length(mistakes) <= 3000),
  add column done_when text not null default '' check (char_length(done_when) <= 3000),
  add column steps jsonb not null default '[]'
    check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 50);

-- ---------------------------------------------------------------------------
-- Who must do a training
-- ---------------------------------------------------------------------------
create table public.training_assignments (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.trainings (id),
  team_id uuid references public.teams (id),
  employee_id uuid references public.employees (id),
  due_date date,                                       -- "finish by" (optional)
  assigned_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id),
  check ((team_id is null) <> (employee_id is null))   -- a department or a person
);
create unique index training_assignments_team_live
  on public.training_assignments (training_id, team_id)
  where removed_at is null and team_id is not null;
create unique index training_assignments_person_live
  on public.training_assignments (training_id, employee_id)
  where removed_at is null and employee_id is not null;
create index training_assignments_training_idx
  on public.training_assignments (training_id) where removed_at is null;
create index training_assignments_employee_idx
  on public.training_assignments (employee_id) where removed_at is null;
create index training_assignments_team_idx
  on public.training_assignments (team_id) where removed_at is null;
create index training_assignments_due_idx
  on public.training_assignments (due_date) where removed_at is null;
select public.protect_from_delete('public.training_assignments');

alter table public.training_assignments enable row level security;
-- Visible to whoever may read the training itself.
create policy "Read assignments of trainings I can read" on public.training_assignments
  for select to authenticated
  using (
    exists (
      select 1 from public.trainings t
      where t.id = training_id
        and public.can_read_sop_for(public.current_employee_id(), t.team_id)
    )
  );
revoke insert, update, delete, truncate, references, trigger
  on public.training_assignments from authenticated;
revoke all on public.training_assignments from anon;
grant select on public.training_assignments to authenticated;

-- ---------------------------------------------------------------------------
-- Who finished a training ("I've completed it")
-- ---------------------------------------------------------------------------
create table public.training_completions (
  training_id uuid not null references public.trainings (id),
  employee_id uuid not null references public.employees (id),
  version integer not null,                            -- the version they completed
  completed_at timestamptz not null default now(),
  primary key (training_id, employee_id)
);
create index training_completions_employee_idx on public.training_completions (employee_id);
select public.protect_from_delete('public.training_completions');

alter table public.training_completions enable row level security;
-- Each person reads their own; progress for leaders is read by the server after its
-- own permission check (canSeeTrainingProgress).
create policy "Read my completions" on public.training_completions
  for select to authenticated
  using (employee_id = public.current_employee_id());
revoke insert, update, delete, truncate, references, trigger
  on public.training_completions from authenticated;
revoke all on public.training_completions from anon;
grant select on public.training_completions to authenticated;
