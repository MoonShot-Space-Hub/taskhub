-- =============================================================================
-- MV Connect · 8000 · Add specific people to a training's audience; fix a real
-- read-access leak found live in production.
--
-- Owner, 2026-12-08 (paraphrased): "add plus button there so i can select any
-- employ hod manger any one like that i want mass customize field" — a training
-- editor can now add any individual employee (any role) to a training's audience
-- directly, alongside the existing department chips, without creating a group or
-- a new "HODs only" concept (both floated earlier in the same conversation, then
-- explicitly set aside in favour of this simpler "+ button, pick a person" shape).
--
-- While building this, a real visibility gap in migration 7900's own
-- `can_read_training_for()` was confirmed against live production data: its
-- blanket `access_level in ('SUPER_ADMIN','FOUNDER','MANAGER','ADMIN')` bypass let
-- every Manager/Admin(Founder)/HR Admin/Super Admin read ANY training regardless
-- of its own department scoping — a Sales-only training was readable by 7
-- leadership-role people outside Sales. That bypass was meant for the people who
-- actually manage trainings (the AI & Automation team, same as SOPs/Tools) plus
-- the Super Admin, not every senior access level. Fixed here: the bypass is now
-- exactly "Super Admin, or AI & Automation team member/lead" (mirroring
-- `can_edit_sop_for`'s own precedent exactly) — everyone else only reads a
-- training that is company-wide, matches their own department, or has them added
-- by name.
--
-- New table `training_people` (training_id, employee_id; removed_at/removed_by,
-- never a real DELETE — same shape as `training_teams`) is a second, independent
-- way into a training's audience, alongside `training_teams`. A training is
-- company-wide only when it has NEITHER department rows NOR specific-people rows
-- (unchanged meaning, just now checked against two tables instead of one).
-- `training_assignments` (who must COMPLETE a training by when) is untouched and
-- stays a separate concept — being added to the audience doesn't require
-- completion, and `assignTraining()`'s own "outsideTeam" guard (TypeScript, not
-- touched by this migration) is updated separately to also allow assigning
-- completion to someone added this way.
-- =============================================================================

create table public.training_people (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.trainings (id),
  employee_id uuid not null references public.employees (id),
  added_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id)
);
create unique index training_people_live
  on public.training_people (training_id, employee_id) where removed_at is null;
create index training_people_training_idx
  on public.training_people (training_id) where removed_at is null;
select public.protect_from_delete('public.training_people');

alter table public.training_people enable row level security;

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
        e.access_level = 'SUPER_ADMIN'
        or public.tools_team_id() = any (public.employee_team_ids(e.id))
        or public.tools_team_id() = any (public.lead_team_ids(e.id))
        or (
          not exists (
            select 1 from public.training_teams tt
            where tt.training_id = p_training and tt.removed_at is null
          )
          and not exists (
            select 1 from public.training_people tp
            where tp.training_id = p_training and tp.removed_at is null
          )
        )
        or exists (
          select 1 from public.training_people tp
          where tp.training_id = p_training and tp.employee_id = e.id and tp.removed_at is null
        )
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

create policy "Read training people" on public.training_people
  for select to authenticated
  using (public.can_read_training_for(public.current_employee_id(), training_id));
revoke insert, update, delete, truncate, references, trigger
  on public.training_people from authenticated;
revoke all on public.training_people from anon;
grant select on public.training_people to authenticated;

-- purge_training (migration 6800, replaced by 7600 then 7900): also clear
-- training_people rows so a hard-deleted training never leaves a dangling
-- foreign key.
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
  delete from public.training_people where training_id = p_training;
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
