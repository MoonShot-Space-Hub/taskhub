-- =============================================================================
-- MK TaskHub · 6000 · Fix: Switch role could not switch back (owner, 2026-11-26)
-- switch_my_access_level() only allowed levels present in role_grants. The person's
-- own level at grant time is deliberately left out of that set (Admin -> Members
-- doesn't offer granting someone their own current level), so nobody who ever used
-- "Switch role" could self-service their way back to it again — the "Switch back"
-- banner button failed with "That access level was not given to you." Now a person
-- may always switch back to their own home_access_level, in addition to whatever is
-- in role_grants.
-- =============================================================================

create or replace function public.switch_my_access_level(p_level public.access_level)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.real_employee_id();
  v_current public.access_level;
  v_home public.access_level;
begin
  if v_me is null then
    raise exception 'Not signed in.' using errcode = '28000';
  end if;

  select access_level, home_access_level into v_current, v_home
    from public.employees where id = v_me;

  if v_current = p_level then
    return;
  end if;

  if p_level <> coalesce(v_home, v_current) and not exists (
    select 1 from public.role_grants
     where employee_id = v_me and access_level = p_level and removed_at is null
  ) then
    raise exception 'That access level was not given to you.' using errcode = '42501';
  end if;

  update public.employees
     set access_level = p_level,
         home_access_level = coalesce(home_access_level, v_current)
   where id = v_me;
  insert into public.role_switches (employee_id, from_level, to_level)
       values (v_me, v_current, p_level);
end;
$$;
