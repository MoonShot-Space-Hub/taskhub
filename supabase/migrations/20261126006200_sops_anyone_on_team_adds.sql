-- =============================================================================
-- MK TaskHub · 6200 · Anyone on a team may add that team's SOPs
-- Owner (2026-11-26): "let sop add anything everyone one can add sop" — every team
-- member (not just its HOD) may now create and edit SOPs for their own team(s).
-- Company-wide SOPs (team_id null) stay HR Admin / Admin / Super Admin only, since
-- those apply to everyone and shouldn't be editable by just anyone.
-- Mirrors canEditSop() in src/lib/sops.ts.
-- =============================================================================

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
        or (p_team is not null and p_team = any (public.employee_team_ids(e.id)))
      )
  )
$$;
