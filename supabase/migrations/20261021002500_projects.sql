-- =============================================================================
-- MK TaskHub · 2500 · Projects (AI Automation): Project → Tasks → Sub tasks
-- Owner (2026-10-21), like the team's sheets:
--   Project:  SR NO · PROJECT · TASKS · OWNER · STATUS
--   Work:     TEAM · DATE · SR NO · PROJECT · TASKS · SUB TASKS · SD · ED · NOD · STATUS
--   * A project has tasks; a task has many sub tasks, each done by a different person.
--   * Sub tasks are REAL tasks (tasks.project_task_id): they show in the person's Tasks
--     tab and Home, get reminders, and "Mark done" updates the project.
--   * SD = tasks.start_date, ED = tasks.due_date, NOD = working days Mon–Sat (in the app).
--   * The AI Automation team adds and changes; the Manager, Admins and Super Admin see.
--   * Nothing is deleted: projects and project tasks are archived.
-- =============================================================================

insert into public.app_settings (key, value, description)
select 'projects_team', to_jsonb(t.id::text), 'Team that uses Projects'
from public.teams t
where t.name = 'AI Automation'
on conflict (key) do nothing;

create or replace function public.projects_team_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(value #>> '{}', '')::uuid from public.app_settings where key = 'projects_team'
$$;

-- Edits projects: active members (main / extra / HOD) of the projects team.
create or replace function public.is_projects_member_for(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee and e.active
      and (public.projects_team_id() = any (public.employee_team_ids(e.id))
           or public.projects_team_id() = any (public.lead_team_ids(e.id)))
  )
$$;

-- Sees projects: members, plus the Manager, Admins and the Super Admin.
create or replace function public.can_see_projects_for(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_projects_member_for(p_employee)
      or exists (select 1 from public.employees e
                  where e.id = p_employee and e.active
                    and e.access_level in ('MANAGER', 'FOUNDER', 'SUPER_ADMIN'))
$$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  sr_no bigint generated always as identity unique,
  name text not null check (char_length(name) between 1 and 200),
  details text not null default '' check (char_length(details) <= 2000),
  owner_id uuid references public.employees (id),
  status public.task_status not null default 'not_started',
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  title text not null check (char_length(title) between 1 and 300),
  owner_id uuid references public.employees (id),
  status public.task_status not null default 'not_started',
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_tasks_project_idx on public.project_tasks (project_id, position);

-- Sub tasks are tasks.
alter table public.tasks
  add column project_task_id uuid references public.project_tasks (id),
  add column start_date date;
create index tasks_project_task_idx on public.tasks (project_task_id) where project_task_id is not null;

create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();
create trigger project_tasks_touch before update on public.project_tasks
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.projects');
select public.protect_from_delete('public.project_tasks');

alter table public.projects enable row level security;
alter table public.project_tasks enable row level security;
create policy "See projects" on public.projects
  for select to authenticated using (public.can_see_projects_for(public.current_employee_id()));
create policy "See project tasks" on public.project_tasks
  for select to authenticated using (public.can_see_projects_for(public.current_employee_id()));

revoke insert, update, delete, truncate, references, trigger
  on public.projects, public.project_tasks from authenticated;
revoke all on public.projects, public.project_tasks from anon;
grant select on public.projects, public.project_tasks to authenticated;
