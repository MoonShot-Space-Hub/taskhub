-- =============================================================================
-- MK TaskHub · 2900 · Projects: only the AI Automation team, Admins and Super Admins
-- Owner (2026-10-22): Projects are seen by the AI Automation team (they edit) and by the
-- Admins (Vishal, Meghana) and Super Admins (read-only). The Manager no longer sees them.
-- =============================================================================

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
                    and e.access_level in ('FOUNDER', 'SUPER_ADMIN'))
$$;
