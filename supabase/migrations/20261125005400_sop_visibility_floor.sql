-- =============================================================================
-- MK TaskHub · 5400 · SOP visibility floor
-- Owner (2026-11-24): on top of today's rule (own department + company-wide, leaders
-- read all), whoever can already edit an SOP may also narrow a sensitive one further by
-- setting a minimum access level: "visible to Employee / HOD / Manager / Admin and up".
-- An SOP with no floor set behaves exactly as before. Whoever may edit the SOP can
-- always read it too, even below the floor, so they are never locked out of their own
-- SOP. This only changes `sops` — the shared `can_read_sop_for()` (also used by
-- Trainings) is untouched.
-- =============================================================================

alter table public.sops
  add column visibility_floor text
    check (visibility_floor is null or visibility_floor in ('HOD', 'MANAGER', 'ADMIN'));

-- Rank for the SOP visibility floor only (not a general org-chart rank): plain Employee
-- 0, HOD 1, Manager 2, HR Admin 3, Admin (Founder) / Super Admin 4.
create or replace function public.sop_floor_rank_for(p_employee uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case public.effective_level_for(p_employee)
    when 'SUPER_ADMIN' then 4
    when 'FOUNDER' then 4
    when 'ADMIN' then 3
    when 'MANAGER' then 2
    when 'LEAD' then 1
    else 0
  end
$$;
revoke execute on function public.sop_floor_rank_for(uuid) from public, anon;
grant execute on function public.sop_floor_rank_for(uuid) to authenticated;

-- Mirrors canEditSop() in src/lib/sops.ts, for the floor bypass below.
create or replace function public.can_edit_sop_for(p_employee uuid, p_team uuid)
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
        e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'ADMIN')
        or (p_team is not null and p_team = any (public.lead_team_ids(e.id)))
      )
  )
$$;
revoke execute on function public.can_edit_sop_for(uuid, uuid) from public, anon;
grant execute on function public.can_edit_sop_for(uuid, uuid) to authenticated;

drop policy "Read SOPs" on public.sops;
create policy "Read SOPs" on public.sops
  for select to authenticated
  using (
    public.can_read_sop_for(public.current_employee_id(), team_id)
    and (
      visibility_floor is null
      or public.sop_floor_rank_for(public.current_employee_id()) >= (
           case visibility_floor when 'HOD' then 1 when 'MANAGER' then 2 when 'ADMIN' then 4 end
         )
      or public.can_edit_sop_for(public.current_employee_id(), team_id)
    )
  );
