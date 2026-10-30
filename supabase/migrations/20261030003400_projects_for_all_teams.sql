-- =============================================================================
-- MK TaskHub · 3400 · Version 1.4: projects for every team + task start dates in history
-- Owner (2026-10-30): HODs, the Manager and the Admins create projects; everyone sees
-- their own teams' projects; the calendar shows a task from its start to its end date.
--   * projects.team_id: the team a project belongs to. Existing projects → the
--     "projects_team" (AI Automation), so nothing changes for them.
--   * Seeing a project: company view (Super Admin, Admins, Manager, HR Admins, System)
--     or a member / HOD of its team. Writing stays on the server (permissions in the app).
--   * Changing a task's start date is recorded in task_history like every other field.
-- =============================================================================

alter table public.projects
  add column team_id uuid references public.teams (id);

update public.projects
   set team_id = public.projects_team_id()
 where team_id is null;

create index projects_team_idx on public.projects (team_id) where archived_at is null;

-- One project: who may see it.
create or replace function public.can_see_project_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees e where e.id = p_employee and e.active)
     and (public.has_company_view_for(p_employee)
          or p_team = any (public.employee_team_ids(p_employee))
          or p_team = any (public.lead_team_ids(p_employee)))
$$;

revoke execute on function public.can_see_project_for(uuid, uuid) from public, anon;
grant execute on function public.can_see_project_for(uuid, uuid) to authenticated;

drop policy "See projects" on public.projects;
drop policy "See project tasks" on public.project_tasks;

create policy "See projects of my teams" on public.projects
  for select to authenticated
  using (public.can_see_project_for(public.current_employee_id(), team_id));

create policy "See tasks of projects I can see" on public.project_tasks
  for select to authenticated
  using (exists (
    select 1 from public.projects p
     where p.id = project_id
       and public.can_see_project_for(public.current_employee_id(), p.team_id)
  ));

-- Task history: also record the start date (same function as 1000, one more field).
create or replace function public.tasks_record_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_label text;
  v_field text;
  v_old jsonb;
  v_new jsonb;
begin
  -- No actor = a person edited the table directly (Supabase dashboard / SQL).
  v_label := case when v_actor is null then 'Manual' else '' end;

  if tg_op = 'INSERT' then
    insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
    values (new.id, coalesce(v_actor, new.created_by), v_label, 'created', null, new.title);
    return new;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach v_field in array array[
    'title', 'details', 'owner_id', 'team_id', 'due_date', 'priority', 'status', 'progress',
    'blocker', 'repeat', 'start_date'
  ] loop
    if v_old -> v_field is distinct from v_new -> v_field then
      insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
      values (new.id, v_actor, v_label, v_field, v_old ->> v_field, v_new ->> v_field);
    end if;
  end loop;
  return new;
end;
$$;
