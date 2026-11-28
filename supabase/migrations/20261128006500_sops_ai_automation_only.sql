-- =============================================================================
-- MK TaskHub · 6500 · SOPs: AI Automation team only, everywhere
-- Owner (2026-11-28): "the AI automation team uploads the training and the SOPs. Only
-- the AI automation team can edit it and remove it and delete it" — replaces the
-- 2026-11-26 "everyone on the team can add" rule (migration 6200). SOP writes stay
-- service-role only (no write RLS on sops); this function is used purely for the
-- visibility-floor read bypass in the "Read SOPs" policy (migration 5400), so whoever
-- may edit an SOP can still read it even below its floor. Mirrors canEditSop() in
-- src/lib/sops.ts, now written exactly like canEditTraining() in src/lib/trainings.ts:
-- the Super Admin, or a member/HOD of the AI Automation team (app setting
-- "tools_team") — p_team (the SOP's own department) no longer matters, kept only so
-- the "Read SOPs" policy's call site needs no change.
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
        e.access_level = 'SUPER_ADMIN'
        or public.tools_team_id() = any (public.employee_team_ids(e.id))
        or public.tools_team_id() = any (public.lead_team_ids(e.id))
      )
  )
$$;
