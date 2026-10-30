-- =============================================================================
-- MK TaskHub · 3500 · Version 1.4: project milestones (owner approved, 2026-10-30)
-- A milestone is a key date in a project ("Launch – 15 Nov"), shown on the project and
-- as a ◆ on the Timeline. Ticked when reached. Nothing is deleted: removed_at hides one.
-- Seen by whoever sees the project; changed only through the server (canEditProject).
-- =============================================================================

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  due_date date not null,
  done_at timestamptz,
  done_by uuid references public.employees (id),
  created_by uuid not null references public.employees (id),
  removed_at timestamptz,                -- hidden, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_milestones_project_idx on public.project_milestones (project_id, due_date)
  where removed_at is null;
comment on table public.project_milestones is 'Milestones are never deleted: removed_at hides one.';

create trigger project_milestones_touch before update on public.project_milestones
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.project_milestones');

alter table public.project_milestones enable row level security;

create policy "See milestones of projects I can see" on public.project_milestones
  for select to authenticated
  using (exists (
    select 1 from public.projects p
     where p.id = project_id
       and public.can_see_project_for(public.current_employee_id(), p.team_id)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.project_milestones from authenticated;
revoke all on public.project_milestones from anon;
grant select on public.project_milestones to authenticated;

-- Super Admin "Delete forever" of an archived project also removes its milestones
-- (same function as 2700, one more line).
create or replace function public.purge_project(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task uuid;
begin
  if not exists (select 1 from public.projects where id = p_id and archived_at is not null) then
    raise exception 'Only archived projects can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  for v_task in select id from public.project_tasks where project_id = p_id loop
    perform public.purge_project_task(v_task, true);
  end loop;
  delete from public.project_milestones where project_id = p_id;
  delete from public.projects where id = p_id;
end;
$$;

revoke execute on function public.purge_project(uuid) from public, anon, authenticated;
