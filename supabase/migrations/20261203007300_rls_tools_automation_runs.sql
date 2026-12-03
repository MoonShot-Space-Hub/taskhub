-- =============================================================================
-- MV Connect · 7300 · PR-05 (AP-006, AP-021): two confirmed RLS gaps from the
-- production audit.
--
--   AP-006 — "Tools & Credentials" (/tools) was restricted to keepers/HR Admin/HODs at
--   the app layer back in Version 2.27 ("A plain Employee no longer sees the page, the
--   menu link or a search result for a tool"), but the database's own RLS policies were
--   never updated to match: `status = 'active'` let ANY signed-in employee read every
--   other department's tool labels, login URLs and auth type directly, bypassing the
--   app entirely (golden rule 4: the database must enforce this independently of the
--   client). Fixed by mirroring src/lib/permissions.ts's canSeeToolsList() exactly:
--   is_tools_keeper() already covers Super Admin/Admin(Founder)/Manager/the AI &
--   Automation team; has_company_view() adds HR Admin and the hidden system account;
--   the new `cardinality(lead_team_ids(...)) > 0` clause adds "any HOD of any
--   department," the one piece those two functions don't already cover. The existing
--   `created_by = current_employee_id()` allowance on "See tools" (so whoever added a
--   tool keeps seeing their own entry even if their role later changes) is preserved
--   unchanged — only the blanket `status = 'active'` clause is removed.
--
--   AP-021 — automation_runs' own policy only checked that the referenced automation
--   ROW EXISTS, not that the viewer passes the same team-visibility predicate
--   "See automations of my teams" already enforces on automations itself — so run
--   metadata (counts, task/tracker-item ids) was readable company-wide regardless of
--   team. Fixed by joining through automations and re-applying that exact predicate.
-- =============================================================================

drop policy if exists "See tools" on public.tools;
create policy "See tools" on public.tools
  for select to authenticated
  using (
    created_by = public.current_employee_id()
    or public.is_tools_keeper()
    or public.has_company_view()
    or cardinality(public.lead_team_ids(public.current_employee_id())) > 0
  );

drop policy if exists "See tool accounts" on public.tool_accounts;
create policy "See tool accounts" on public.tool_accounts
  for select to authenticated
  using (
    public.is_tools_keeper()
    or public.has_company_view()
    or cardinality(public.lead_team_ids(public.current_employee_id())) > 0
  );

drop policy if exists "See runs of automations I can see" on public.automation_runs;
create policy "See runs of automations I can see" on public.automation_runs
  for select to authenticated
  using (
    exists (
      select 1 from public.automations a
       where a.id = automation_id
         and public.current_employee_id() is not null
         and (a.team_id is null
              or public.has_company_view_for(public.current_employee_id())
              or a.team_id = any (public.employee_team_ids(public.current_employee_id()))
              or a.team_id = any (public.lead_team_ids(public.current_employee_id())))
    )
  );
