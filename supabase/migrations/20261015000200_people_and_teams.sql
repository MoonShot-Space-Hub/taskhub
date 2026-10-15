-- =============================================================================
-- MK TaskHub · 0200 · People, teams and access
-- teams, employees, employee_teams (extra teams), team_leads, app_settings,
-- sign-in allowlist + linking, and the access helper functions that every
-- Row Level Security policy uses.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null unique check (char_length(name) between 1 and 60),
  is_hidden boolean not null default false, -- the "System" team never shows in lists
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.teams is 'The 13 teams. Never deleted.';

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique,                 -- employee_id column from the team CSV
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  access_level public.access_level not null default 'MEMBER',
  main_team_id uuid not null references public.teams (id),
  reports_to uuid references public.employees (id),
  active boolean not null default true,      -- "switched off" = false; nobody is deleted
  language text not null default 'en' check (language in ('en', 'mr', 'hi')),
  is_hidden boolean not null default false,  -- SYSTEM account: hidden from lists and reports
  notes text not null default '',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reports_to is distinct from id)
);
create unique index employees_email_key on public.employees (email);
create index employees_main_team_idx on public.employees (main_team_id);
comment on table public.employees is
  'Everyone who may use the app. Only active rows can sign in. Never deleted: switch off instead.';

-- Extra teams (main team lives on employees.main_team_id). Removing = set removed_at.
create table public.employee_teams (
  employee_id uuid not null references public.employees (id),
  team_id uuid not null references public.teams (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (employee_id, team_id)
);
create index employee_teams_team_idx on public.employee_teams (team_id) where removed_at is null;

-- Team leads chosen by admins. One team can have several leads. Removing = set removed_at.
create table public.team_leads (
  team_id uuid not null references public.teams (id),
  employee_id uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (team_id, employee_id)
);
create index team_leads_employee_idx on public.team_leads (employee_id) where removed_at is null;

-- Small key/value store for admin settings.
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_by uuid references public.employees (id),
  updated_at timestamptz not null default now()
);

create trigger teams_touch before update on public.teams
  for each row execute function public.touch_updated_at();
create trigger employees_touch before update on public.employees
  for each row execute function public.touch_updated_at();
create trigger app_settings_touch before update on public.app_settings
  for each row execute function public.touch_updated_at();

select public.protect_from_delete('public.teams');
select public.protect_from_delete('public.employees');
select public.protect_from_delete('public.employee_teams');
select public.protect_from_delete('public.team_leads');
select public.protect_from_delete('public.app_settings');

-- ---------------------------------------------------------------------------
-- Reference data: the real team list (not personal data) and default settings
-- ---------------------------------------------------------------------------

insert into public.teams (slug, name, is_hidden, sort_order) values
  ('management', 'Management', false, 10),
  ('admin', 'Admin', false, 20),
  ('ads', 'Ads', false, 30),
  ('ai-automation', 'AI Automation', false, 40),
  ('av-team', 'AV Team', false, 50),
  ('content', 'Content', false, 60),
  ('pages', 'Pages', false, 70),
  ('sales', 'Sales', false, 80),
  ('social-media', 'Social Media', false, 90),
  ('studio', 'Studio', false, 100),
  ('support', 'Support', false, 110),
  ('trading-sales', 'Trading / Sales', false, 120),
  ('system', 'System', true, 999);

insert into public.app_settings (key, value, description) values
  ('members_see_team_tasks', 'true',
   'Members can see their team''s tasks (read-only).'),
  ('storage_provider', '"supabase"',
   'Where new files go: "google_drive" once Drive is connected, otherwise "supabase".'),
  ('drive_mode', '"personal"',
   '"personal" = system Gmail account via OAuth; "shared_drive" = Google Workspace shared drive.');

-- ---------------------------------------------------------------------------
-- Access helpers
-- Every helper has an explicit-employee version (*_for) that the server can call
-- for any employee, and a session version that uses the signed-in user.
-- All are SECURITY DEFINER so RLS policies can call them without recursion.
-- ---------------------------------------------------------------------------

-- The employee linked to the signed-in Supabase user (null if none / switched off).
create or replace function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.employees e
  where e.auth_user_id = (select auth.uid()) and e.active
$$;

create or replace function public.employee_level(p_employee uuid)
returns public.access_level
language sql
stable
security definer
set search_path = ''
as $$
  select e.access_level from public.employees e where e.id = p_employee
$$;

-- Main team + active extra teams.
create or replace function public.employee_team_ids(p_employee uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t.team_id), '{}')
  from (
    select e.main_team_id as team_id from public.employees e where e.id = p_employee
    union
    select et.team_id from public.employee_teams et
    where et.employee_id = p_employee and et.removed_at is null
  ) t
$$;

-- Teams this employee currently leads.
create or replace function public.lead_team_ids(p_employee uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(tl.team_id), '{}')
  from public.team_leads tl
  where tl.employee_id = p_employee and tl.removed_at is null
$$;

-- FOUNDER, MANAGER, ADMIN and SYSTEM see everything company-wide.
create or replace function public.has_company_view_for(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select e.access_level in ('FOUNDER', 'MANAGER', 'ADMIN', 'SYSTEM') and e.active
     from public.employees e where e.id = p_employee),
    false)
$$;

create or replace function public.has_company_view()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_company_view_for(public.current_employee_id())
$$;

-- Effective level used by the permission rules: MEMBER + leads a team = LEAD.
create or replace function public.effective_level_for(p_employee uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when e.access_level = 'MEMBER' and cardinality(public.lead_team_ids(e.id)) > 0 then 'LEAD'
    else e.access_level::text
  end
  from public.employees e
  where e.id = p_employee
$$;

create or replace function public.app_setting_bool(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (s.value)::text::boolean from public.app_settings s where s.key = p_key), false)
$$;

-- Who approves "need more time" / gets escalations for this employee.
--   member  -> lead of their main team if set, else reports_to, else the manager
--   lead    -> manager
--   admin   -> manager
--   manager -> founder
--   founder -> nobody
create or replace function public.approver_for(p_employee uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_level text := public.effective_level_for(p_employee);
  v_emp public.employees%rowtype;
  v_result uuid;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    return null;
  end if;

  if v_level = 'MEMBER' then
    select tl.employee_id into v_result
    from public.team_leads tl
    join public.employees le on le.id = tl.employee_id and le.active
    where tl.team_id = v_emp.main_team_id and tl.removed_at is null and tl.employee_id <> p_employee
    order by tl.created_at
    limit 1;

    if v_result is null and v_emp.reports_to is not null then
      select r.id into v_result from public.employees r where r.id = v_emp.reports_to and r.active;
    end if;
  end if;

  if v_result is null and v_level in ('MEMBER', 'LEAD', 'ADMIN', 'SYSTEM') then
    select m.id into v_result from public.employees m
    where m.access_level = 'MANAGER' and m.active
    order by m.created_at limit 1;
  end if;

  if v_result is null and v_level in ('MEMBER', 'LEAD', 'ADMIN', 'SYSTEM', 'MANAGER') then
    select f.id into v_result from public.employees f
    where f.access_level = 'FOUNDER' and f.active
    order by f.created_at limit 1;
  end if;

  return v_result;
end;
$$;

-- May p_actor give tasks to p_target?
--   FOUNDER anyone · MANAGER anyone except founders · ADMIN/SYSTEM members, leads, admins
--   LEAD self + members of their teams · MEMBER self only. Hidden or switched-off people: never.
create or replace function public.can_assign_to_for(p_actor uuid, p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor_level text := public.effective_level_for(p_actor);
  v_target public.employees%rowtype;
begin
  if v_actor_level is null or not exists (select 1 from public.employees where id = p_actor and active) then
    return false;
  end if;

  select * into v_target from public.employees where id = p_target;
  if not found or not v_target.active then
    return false;
  end if;
  if p_actor = p_target then
    return true;
  end if;
  if v_target.is_hidden then
    return false;
  end if;

  return case v_actor_level
    when 'FOUNDER' then true
    when 'MANAGER' then v_target.access_level <> 'FOUNDER'
    when 'ADMIN' then v_target.access_level in ('MEMBER', 'ADMIN')
    when 'SYSTEM' then v_target.access_level in ('MEMBER', 'ADMIN')
    when 'LEAD' then v_target.access_level = 'MEMBER'
      and public.employee_team_ids(p_target) && public.lead_team_ids(p_actor)
    else false
  end;
end;
$$;

create or replace function public.can_assign_to(p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_assign_to_for(public.current_employee_id(), p_target)
$$;

-- ---------------------------------------------------------------------------
-- Access-level guard (second line of defence behind src/lib/permissions.ts)
-- When the app changes a person on behalf of an actor:
--   FOUNDER may set any level · ADMIN/SYSTEM may set MEMBER or ADMIN, and may not
--   change people who are MANAGER or FOUNDER · nobody else may change levels.
-- Changes made without an actor (owner's import script, dashboard) are allowed.
-- ---------------------------------------------------------------------------

create or replace function public.employees_guard_access_level()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.request_actor_id();
  v_actor_level public.access_level;
begin
  if v_actor is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.access_level = old.access_level then
    return new;
  end if;

  select access_level into v_actor_level from public.employees where id = v_actor and active;

  if v_actor_level = 'FOUNDER' then
    return new;
  end if;
  if v_actor_level in ('ADMIN', 'SYSTEM')
     and new.access_level in ('MEMBER', 'ADMIN')
     and (tg_op = 'INSERT' or old.access_level in ('MEMBER', 'ADMIN')) then
    return new;
  end if;

  raise exception 'You are not allowed to give the % access level.', new.access_level
    using errcode = '42501';
end;
$$;

create trigger employees_access_level_guard
  before insert or update of access_level on public.employees
  for each row execute function public.employees_guard_access_level();

-- ---------------------------------------------------------------------------
-- Sign-in allowlist and linking
-- ---------------------------------------------------------------------------

-- Supabase Auth hook: only active employees may create an account.
-- Enable it in Dashboard -> Authentication -> Hooks -> "Before user created"
-- (see docs/supabase-setup.md). Local config: supabase/config.toml.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if exists (select 1 from public.employees e where e.email = v_email and e.active) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Ask your admin to add you to MK TaskHub.'));
end;
$$;

grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public;
grant usage on schema public to supabase_auth_admin;
grant select on public.employees to supabase_auth_admin;

-- Links a Supabase user to the employee with the same email (case-insensitive).
create or replace function public.link_auth_user(p_user_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.employees e
     set auth_user_id = p_user_id
   where e.email = lower(p_email)
     and e.active
     and (e.auth_user_id is null or e.auth_user_id = p_user_id)
  returning e.id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.link_auth_user(uuid, text) from authenticated, anon, public;

create or replace function public.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.link_auth_user(new.id, new.email);
  return new;
end;
$$;

create trigger link_employee_on_signup
  after insert on auth.users
  for each row execute function public.on_auth_user_created();

-- ---------------------------------------------------------------------------
-- Row Level Security: signed-in employees may only read. All writes go through
-- the server with the service-role key (which bypasses RLS).
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;
alter table public.employees enable row level security;
alter table public.employee_teams enable row level security;
alter table public.team_leads enable row level security;
alter table public.app_settings enable row level security;

create policy "Employees see visible teams" on public.teams
  for select to authenticated
  using (public.current_employee_id() is not null and (not is_hidden or public.has_company_view()));

create policy "Employees see the people directory" on public.employees
  for select to authenticated
  using (
    public.current_employee_id() is not null
    and (not is_hidden or public.has_company_view() or id = public.current_employee_id())
  );

create policy "Employees see team memberships" on public.employee_teams
  for select to authenticated
  using (public.current_employee_id() is not null);

create policy "Employees see team leads" on public.team_leads
  for select to authenticated
  using (public.current_employee_id() is not null);

create policy "Employees read settings" on public.app_settings
  for select to authenticated
  using (public.current_employee_id() is not null);

-- Employees may record that they were here (only their own last_seen_at).
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.employees set last_seen_at = now()
  where id = public.current_employee_id()
    and (last_seen_at is null or last_seen_at < now() - interval '5 minutes')
$$;
grant execute on function public.touch_last_seen() to authenticated;
