-- =============================================================================
-- MK TaskHub · 5700 · Multiple roles for one person (owner, 2026-11-25)
-- The Super Admin may allow a specific person to switch between more than one
-- access level themselves — e.g. someone whose main role is Manager may also be
-- allowed to use MV Connect as a plain Employee. Never Super Admin itself: there is
-- always exactly one real Super Admin. Switching changes employees.access_level for
-- real, so every existing rule (dashboards, side menu, Row Level Security) already
-- follows it with no changes anywhere else — exactly as if they really held that
-- level. home_access_level remembers the level they had before their first switch,
-- so the app can always offer a way back and show a small reminder banner.
-- =============================================================================

alter table public.employees add column home_access_level public.access_level;

create table public.role_grants (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  access_level public.access_level not null,
  granted_by uuid not null references public.employees (id),
  granted_at timestamptz not null default now(),
  removed_at timestamptz,
  check (access_level not in ('SUPER_ADMIN', 'SYSTEM'))
);
create unique index role_grants_active_idx
  on public.role_grants (employee_id, access_level) where removed_at is null;
select public.protect_from_delete('public.role_grants');

alter table public.role_grants enable row level security;
create policy "See your own role grants, or everyone's as Super Admin" on public.role_grants
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.employee_level(public.current_employee_id()) = 'SUPER_ADMIN'
  );
revoke insert, update, delete, truncate, references, trigger on public.role_grants
  from authenticated;
revoke all on public.role_grants from anon;
grant select on public.role_grants to authenticated;

-- Who switched themselves to what, and when — kept forever.
create table public.role_switches (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  from_level public.access_level not null,
  to_level public.access_level not null,
  switched_at timestamptz not null default now()
);
select public.protect_append_only('public.role_switches');

alter table public.role_switches enable row level security;
create policy "See your own switches, or everyone's as Super Admin" on public.role_switches
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.employee_level(public.current_employee_id()) = 'SUPER_ADMIN'
  );
revoke insert, update, delete, truncate, references, trigger on public.role_switches
  from authenticated;
revoke all on public.role_switches from anon;
grant select on public.role_switches to authenticated;

-- The only way employees.access_level changes outside Admin → People: a person
-- switching themselves to a level the Super Admin already granted them. Runs as the
-- real signed-in person always (never while a Super Admin is only switched to view/
-- act as someone — real_employee_id() ignores that), and checks role_grants itself,
-- so it needs no actor header and does not touch employees_guard_access_level.
create or replace function public.switch_my_access_level(p_level public.access_level)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.real_employee_id();
  v_current public.access_level;
begin
  if v_me is null then
    raise exception 'Not signed in.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.role_grants
     where employee_id = v_me and access_level = p_level and removed_at is null
  ) then
    raise exception 'That access level was not given to you.' using errcode = '42501';
  end if;

  select access_level into v_current from public.employees where id = v_me;
  if v_current = p_level then
    return;
  end if;

  update public.employees
     set access_level = p_level,
         home_access_level = coalesce(home_access_level, v_current)
   where id = v_me;
  insert into public.role_switches (employee_id, from_level, to_level)
       values (v_me, v_current, p_level);
end;
$$;
revoke execute on function public.switch_my_access_level(public.access_level) from public, anon;
grant execute on function public.switch_my_access_level(public.access_level) to authenticated;
