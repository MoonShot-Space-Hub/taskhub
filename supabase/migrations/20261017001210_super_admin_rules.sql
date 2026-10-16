-- =============================================================================
-- MK TaskHub · 1210 · Rules for SUPER_ADMIN (mirrors src/lib/permissions.ts)
--   SUPER_ADMIN: everything, everyone.
--   FOUNDER (shown as "Admin"): everything except Super Admin's tasks / profile.
--   MANAGER: all work except Admins' and Super Admin's.
--   ADMIN (shown as "HR Admin"): people + settings, work of employees / HR admins.
-- Approvals: manager → Admin (FOUNDER) → Super Admin → nobody.
-- =============================================================================

create or replace function public.has_company_view_for(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER', 'ADMIN', 'SYSTEM') and e.active
     from public.employees e where e.id = p_employee),
    false)
$$;

-- Who approves "need more time" / gets escalations:
--   member → HOD of their main team, else reports_to, else the manager
--   HOD / HR admin / system → manager · manager → Admin · Admin → Super Admin · Super Admin → nobody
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
  if not found or v_level = 'SUPER_ADMIN' then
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

  if v_result is null then
    select s.id into v_result from public.employees s
    where s.access_level = 'SUPER_ADMIN' and s.active and s.id <> p_employee
    order by s.created_at limit 1;
  end if;

  return v_result;
end;
$$;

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
    when 'SUPER_ADMIN' then true
    when 'FOUNDER' then v_target.access_level <> 'SUPER_ADMIN'
    when 'MANAGER' then v_target.access_level not in ('FOUNDER', 'SUPER_ADMIN')
    when 'ADMIN' then v_target.access_level in ('MEMBER', 'ADMIN')
    when 'SYSTEM' then v_target.access_level in ('MEMBER', 'ADMIN')
    when 'LEAD' then v_target.access_level = 'MEMBER'
      and public.employee_team_ids(p_target) && public.lead_team_ids(p_actor)
    else false
  end;
end;
$$;

-- Access-level guard: Super Admin may set any level; Admin (FOUNDER) any level except
-- Super Admin and not on a Super Admin; HR admin / system only MEMBER ↔ ADMIN.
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

  if v_actor_level = 'SUPER_ADMIN' then
    return new;
  end if;
  if v_actor_level = 'FOUNDER'
     and new.access_level <> 'SUPER_ADMIN'
     and (tg_op = 'INSERT' or old.access_level <> 'SUPER_ADMIN') then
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

  if v_task.owner_id = p_employee and v_task.created_by = p_employee then
    return true;
  end if;

  return case v_level
    when 'SUPER_ADMIN' then true
    when 'FOUNDER' then v_owner_level <> 'SUPER_ADMIN'
    when 'MANAGER' then v_owner_level not in ('FOUNDER', 'SUPER_ADMIN')
    when 'ADMIN' then v_owner_level = 'MEMBER'
    when 'SYSTEM' then v_owner_level = 'MEMBER'
    when 'LEAD' then v_task.team_id = any (public.lead_team_ids(p_employee))
    else false
  end;
end;
$$;

create or replace function public.can_post_in_for(p_employee uuid, p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_conversation_member_for(p_employee, p_conversation)
     and (
       (select c.kind from public.conversations c where c.id = p_conversation) <> 'announcement'
       or public.employee_level(p_employee) in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER', 'ADMIN', 'SYSTEM')
     )
$$;

drop policy "Reports made for me or my scope" on public.reports;
create policy "Reports made for me or my scope" on public.reports
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or (scope = 'team' and team_id = any (public.lead_team_ids(public.current_employee_id())))
    or (scope = 'company'
        and public.employee_level(public.current_employee_id()) in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER'))
  );
