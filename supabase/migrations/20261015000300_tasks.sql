-- =============================================================================
-- MK TaskHub · 0300 · Tasks
-- tasks (human code T-00042), task_history (append-only, written by trigger),
-- task_comments (append-only), approvals (need more time / ask another team),
-- and the task access helpers.
-- =============================================================================

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  code text generated always as ('T-' || lpad(number::text, 5, '0')) stored,
  title text not null check (char_length(title) between 1 and 300),
  details text not null default '',
  owner_id uuid not null references public.employees (id),     -- who does it
  created_by uuid not null references public.employees (id),   -- who gave it
  team_id uuid not null references public.teams (id),
  due_date date not null,                                        -- India business date
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'not_started',
  progress smallint not null default 0 check (progress between 0 and 100),
  blocker text not null default '',
  source public.task_source not null default 'app',
  source_ref jsonb not null default '{}',                        -- e.g. {"message_id": "..."}
  -- AI early-warning fields (written by the early-warning job, not tracked in history)
  risk_level text check (risk_level in ('low', 'medium', 'high')),
  risk_reason text,
  risk_checked_at timestamptz,
  last_update_at timestamptz not null default now(),             -- last status/progress/blocker change
  done_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_owner_idx on public.tasks (owner_id, status);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_team_idx on public.tasks (team_id, status);
create index tasks_due_idx on public.tasks (due_date) where status not in ('done', 'cancelled');
comment on table public.tasks is 'Tasks are never deleted: set status to cancelled.';

create table public.task_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id),
  actor_id uuid references public.employees (id),
  actor_label text not null default '',   -- 'Manual' when changed outside the app
  field text not null,                    -- 'created' for the first row
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index task_history_task_idx on public.task_history (task_id, created_at);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  author_id uuid references public.employees (id),
  body text not null check (char_length(body) between 1 and 5000),
  ai_generated boolean not null default false,
  created_at timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  kind public.approval_kind not null,
  status public.approval_status not null default 'pending',
  requested_by uuid not null references public.employees (id),
  approver_id uuid references public.employees (id),   -- person who must decide
  task_id uuid references public.tasks (id),            -- more_time: the task
  team_id uuid references public.teams (id),            -- cross_team: the team asked
  requested_due_date date,                              -- more_time: proposed new date
  message text not null default '',                     -- reason / what is needed
  decided_by uuid references public.employees (id),
  decided_at timestamptz,
  decision_note text not null default '',
  created_task_id uuid references public.tasks (id),    -- cross_team: task made from it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'more_time' or (task_id is not null and requested_due_date is not null)),
  check (kind <> 'cross_team' or team_id is not null)
);
create index approvals_approver_idx on public.approvals (approver_id, status);
create index approvals_team_idx on public.approvals (team_id, status);

create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger approvals_touch before update on public.approvals
  for each row execute function public.touch_updated_at();

select public.protect_from_delete('public.tasks');
select public.protect_from_delete('public.approvals');
select public.protect_append_only('public.task_history');
select public.protect_append_only('public.task_comments');

-- ---------------------------------------------------------------------------
-- Status bookkeeping: done_at / cancelled_at / last_update_at
-- ---------------------------------------------------------------------------

create or replace function public.tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.done_at := case when new.status = 'done' then now() end;
    new.cancelled_at := case when new.status = 'cancelled' then now() end;
    if new.status = 'done' then
      new.progress := 100;
    end if;
  end if;

  if tg_op = 'UPDATE' and (
       new.status is distinct from old.status
       or new.progress is distinct from old.progress
       or new.blocker is distinct from old.blocker) then
    new.last_update_at := now();
  end if;
  return new;
end;
$$;

create trigger tasks_bookkeeping before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

-- ---------------------------------------------------------------------------
-- History: every change lands in task_history (golden rule 5)
-- ---------------------------------------------------------------------------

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
    'title', 'details', 'owner_id', 'team_id', 'due_date', 'priority', 'status', 'progress', 'blocker'
  ] loop
    if v_old -> v_field is distinct from v_new -> v_field then
      insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
      values (new.id, v_actor, v_label, v_field, v_old ->> v_field, v_new ->> v_field);
    end if;
  end loop;
  return new;
end;
$$;

create trigger tasks_history after insert or update on public.tasks
  for each row execute function public.tasks_record_history();

-- ---------------------------------------------------------------------------
-- Task access helpers (mirrored in src/lib/permissions.ts)
-- ---------------------------------------------------------------------------

-- See: FOUNDER/MANAGER/ADMIN/SYSTEM all · own + given · LEAD their teams' tasks ·
--      MEMBER their teams' tasks when "members_see_team_tasks" is on (read-only).
create or replace function public.can_see_task_for(p_employee uuid, p_task uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_level text := public.effective_level_for(p_employee);
begin
  if v_level is null or not exists (select 1 from public.employees where id = p_employee and active) then
    return false;
  end if;
  select * into v_task from public.tasks where id = p_task;
  if not found then
    return false;
  end if;

  if public.has_company_view_for(p_employee) then
    return true;
  end if;
  if v_task.owner_id = p_employee or v_task.created_by = p_employee then
    return true;
  end if;
  if v_task.team_id = any (public.lead_team_ids(p_employee)) then
    return true;
  end if;
  return public.app_setting_bool('members_see_team_tasks')
     and v_task.team_id = any (public.employee_team_ids(p_employee));
end;
$$;

create or replace function public.can_see_task(p_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_see_task_for(public.current_employee_id(), p_task)
$$;

-- Manage (due date, priority, reassign, hold, cancel):
--   FOUNDER all · MANAGER all except founders' tasks · ADMIN/SYSTEM tasks of members/leads ·
--   LEAD tasks in their teams · MEMBER only tasks they created for themselves.
create or replace function public.can_manage_task_for(p_employee uuid, p_task uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_level text := public.effective_level_for(p_employee);
  v_owner_level public.access_level;
begin
  if v_level is null or not exists (select 1 from public.employees where id = p_employee and active) then
    return false;
  end if;
  select * into v_task from public.tasks where id = p_task;
  if not found then
    return false;
  end if;
  select access_level into v_owner_level from public.employees where id = v_task.owner_id;

  -- Everyone may manage a task they created for themselves.
  if v_task.owner_id = p_employee and v_task.created_by = p_employee then
    return true;
  end if;

  return case v_level
    when 'FOUNDER' then true
    when 'MANAGER' then v_owner_level <> 'FOUNDER'
    when 'ADMIN' then v_owner_level = 'MEMBER'
    when 'SYSTEM' then v_owner_level = 'MEMBER'
    when 'LEAD' then v_task.team_id = any (public.lead_team_ids(p_employee))
    else false
  end;
end;
$$;

-- Update status / progress / blocker: the owner, plus anyone who can manage the task.
create or replace function public.can_update_task_for(p_employee uuid, p_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t
    join public.employees e on e.id = p_employee and e.active
    where t.id = p_task and t.owner_id = p_employee
  ) or public.can_manage_task_for(p_employee, p_task)
$$;

-- Approvals are visible to the requester, the approver, company-wide viewers and,
-- for "ask another team", the leads of the team that was asked.
create or replace function public.can_see_approval_for(p_employee uuid, p_approval uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.approvals a
    where a.id = p_approval
      and (
        a.requested_by = p_employee
        or a.approver_id = p_employee
        or public.has_company_view_for(p_employee)
        or (a.kind = 'cross_team' and a.team_id = any (public.lead_team_ids(p_employee)))
      )
  ) and exists (select 1 from public.employees where id = p_employee and active)
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security (read-only for signed-in users)
-- ---------------------------------------------------------------------------

alter table public.tasks enable row level security;
alter table public.task_history enable row level security;
alter table public.task_comments enable row level security;
alter table public.approvals enable row level security;

create policy "See allowed tasks" on public.tasks
  for select to authenticated using (public.can_see_task(id));

create policy "See history of allowed tasks" on public.task_history
  for select to authenticated using (public.can_see_task(task_id));

create policy "See comments of allowed tasks" on public.task_comments
  for select to authenticated using (public.can_see_task(task_id));

create policy "See own approvals" on public.approvals
  for select to authenticated
  using (public.can_see_approval_for(public.current_employee_id(), id));
