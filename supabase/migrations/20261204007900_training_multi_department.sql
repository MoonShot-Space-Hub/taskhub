-- =============================================================================
-- MV Connect · 7900 · A training can belong to more than one department
-- Owner (2026-12-04): "the training can be given to the multiple time so add the
-- feature i can select multiple team while allocating the training." The server
-- (assignTraining) and the "Assign" picker already supported giving a company-wide
-- training to several departments at once; the one real restriction was a training
-- that itself belongs to a single department ("A department's training can only
-- go to that department") — asked whether that should change too, owner: "Yes —
-- let it belong to several departments."
--
-- New table `training_teams` (training_id, team_id; removed_at/removed_by, never a
-- real DELETE — same shape as training_assignments) replaces `trainings.team_id` as
-- the live source of truth for "which department(s) is this training for" — zero
-- rows means company-wide, exactly as `team_id is null` did before. The old
-- `trainings.team_id` column is left exactly as it is (kept for history, matching
-- every other "old column, new shape" change in this app) and backfilled into the
-- new table once here so nothing existing changes meaning.
--
-- A new security-definer function `can_read_training_for(employee, training)`
-- mirrors `can_read_sop_for`'s own rule (company-wide for all, a department's for
-- its people, leaders read all) but across every row in `training_teams` for that
-- training — SOPs and `can_read_sop_for()` itself are completely untouched, this is
-- a Trainings-only change. It replaces `team_id`-based reads on `trainings` and
-- `training_assignments`. `training_attachments`'s own policy (a plain EXISTS
-- against `trainings`) needed no change — it already inherits whatever `trainings`'
-- own policy decides, under the caller's own RLS, no separate copy of this logic.
-- `training_teams`'s own read policy calls the same security-definer function
-- directly (never through `trainings`' RLS policy) to avoid a circular policy
-- evaluation (trainings → training_teams → trainings → ...).
-- =============================================================================

create table public.training_teams (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.trainings (id),
  team_id uuid not null references public.teams (id),
  assigned_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id)
);
create unique index training_teams_live
  on public.training_teams (training_id, team_id) where removed_at is null;
create index training_teams_training_idx
  on public.training_teams (training_id) where removed_at is null;
select public.protect_from_delete('public.training_teams');

-- One-time backfill from the existing single `team_id`, guarded so it only ever
-- runs once (same pattern as migration 6900's section-nesting backfill).
insert into public.training_teams (training_id, team_id, assigned_by)
select t.id, t.team_id, t.created_by
from public.trainings t
where t.team_id is not null
  and not exists (select 1 from public.training_teams tt where tt.training_id = t.id);

alter table public.training_teams enable row level security;

create or replace function public.can_read_training_for(p_employee uuid, p_training uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee and e.active
      and (
        not exists (
          select 1 from public.training_teams tt
          where tt.training_id = p_training and tt.removed_at is null
        )
        or e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER', 'ADMIN')
        or exists (
          select 1 from public.training_teams tt
          where tt.training_id = p_training and tt.removed_at is null
            and (
              tt.team_id = any (public.employee_team_ids(e.id))
              or tt.team_id = any (public.lead_team_ids(e.id))
            )
        )
      )
  )
$$;
revoke execute on function public.can_read_training_for(uuid, uuid) from public, anon;
grant execute on function public.can_read_training_for(uuid, uuid) to authenticated;

create policy "Read training teams" on public.training_teams
  for select to authenticated
  using (public.can_read_training_for(public.current_employee_id(), training_id));
revoke insert, update, delete, truncate, references, trigger
  on public.training_teams from authenticated;
revoke all on public.training_teams from anon;
grant select on public.training_teams to authenticated;

drop policy "Read trainings" on public.trainings;
create policy "Read trainings" on public.trainings
  for select to authenticated
  using (public.can_read_training_for(public.current_employee_id(), id));

drop policy "Read assignments of trainings I can read" on public.training_assignments;
create policy "Read assignments of trainings I can read" on public.training_assignments
  for select to authenticated
  using (public.can_read_training_for(public.current_employee_id(), training_id));

-- purge_training (migration 6800, replaced by 7600): also clear training_teams rows
-- so a hard-deleted training never leaves a dangling foreign key.
create or replace function public.purge_training(p_training uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pdf text;
  v_steps jsonb;
  v_path text;
begin
  if not exists (
    select 1 from public.trainings where id = p_training and archived_at is not null
  ) then
    raise exception 'Only archived trainings can be deleted' using errcode = 'P0001';
  end if;
  select pdf_path, steps into v_pdf, v_steps from public.trainings where id = p_training;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.training_teams where training_id = p_training;
  delete from public.training_attachments where training_id = p_training;
  delete from public.training_assignments where training_id = p_training;
  delete from public.training_completions where training_id = p_training;
  delete from public.trainings where id = p_training;
  if v_pdf is not null then
    return next v_pdf;
  end if;
  for v_path in
    select elem ->> 'image'
      from jsonb_array_elements(coalesce(v_steps, '[]'::jsonb)) as elem
     where elem ->> 'image' is not null
  loop
    return next v_path;
  end loop;
  for v_path in
    select storage_path from public.training_attachments
     where training_id = p_training and kind = 'file' and storage_path is not null
  loop
    return next v_path;
  end loop;
end;
$$;
revoke execute on function public.purge_training(uuid) from public, anon, authenticated;
grant execute on function public.purge_training(uuid) to service_role;
