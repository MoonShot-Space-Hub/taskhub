-- =============================================================================
-- Trainings: FOUNDER and MANAGER ("Management" access — Vishal, Meghana, Devang)
-- can see every department's trainings again when the Trainings filter is set to
-- "All", not just company-wide ones, their own department's, and ones they were
-- personally added to. Version 2.119 (migration 8000) narrowed the leadership
-- bypass down to Super Admin + AI & Automation only, after finding a Sales-only
-- training was readable by every leadership-role person outside Sales — but that
-- also meant Management could no longer see the whole company's training picture
-- on "All", which is exactly the oversight they need. Owner, 2026-12-14: "vishal
-- sir is in management acces so let them see everyones after clicking on all they
-- are not able to see whole team which training is given."
--
-- HR Admin stays out of this bypass (not named in the ask, and this app already
-- treats HR Admin's own dashboard separately from "Management" — Vishal/Meghana
-- as FOUNDER and Devang as MANAGER). AI & Automation's own edit/manage rights are
-- unaffected; this only widens who may READ.
-- =============================================================================

create or replace function public.can_read_training_for(p_employee uuid, p_training uuid)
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
        e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER')
        or public.tools_team_id() = any (public.employee_team_ids(e.id))
        or public.tools_team_id() = any (public.lead_team_ids(e.id))
        or (
          not exists (
            select 1 from public.training_teams tt
            where tt.training_id = p_training and tt.removed_at is null
          )
          and not exists (
            select 1 from public.training_people tp
            where tp.training_id = p_training and tp.removed_at is null
          )
        )
        or exists (
          select 1 from public.training_people tp
          where tp.training_id = p_training and tp.employee_id = e.id and tp.removed_at is null
        )
        or exists (
          select 1 from public.training_teams tt
          where tt.training_id = p_training and tt.removed_at is null
            and (
              tt.team_id = any (public.employee_team_ids(e.id))
              or tt.team_id = any (public.lead_team_ids(e.id))
            )
        )
      )
  )
$$;
revoke execute on function public.can_read_training_for(uuid, uuid) from public, anon;
grant execute on function public.can_read_training_for(uuid, uuid) to authenticated;
