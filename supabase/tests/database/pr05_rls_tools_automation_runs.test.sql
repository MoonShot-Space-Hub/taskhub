-- =============================================================================
-- PR-05 (AP-006, AP-021) regression test: Tools & Credentials RLS and
-- automation_runs RLS, verified across all six access levels plus the AI &
-- Automation team-membership keeper path and department boundaries.
-- Run with:  npm run test:db
-- Everything happens inside one transaction and is rolled back at the end, so the
-- database is left untouched. Uses its own FAKE people (example.com).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures: one of each of the six access levels, plus a plain AI & Automation
-- team member (to prove the keeper-by-team-membership path), and an HOD of a
-- department that is NOT AI & Automation (to prove the new "any HOD" clause).
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values
  ('70000000-0000-4000-8000-000000000001', 'pr5.employee@example.com',  'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000002', 'pr5.hod@example.com',      'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000003', 'pr5.manager@example.com',  'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000004', 'pr5.hradmin@example.com',  'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000005', 'pr5.founder@example.com',  'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000006', 'pr5.superadmin@example.com','authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000007', 'pr5.aiteam@example.com',   'authenticated', 'authenticated'),
  ('70000000-0000-4000-8000-000000000008', 'pr5.other@example.com',    'authenticated', 'authenticated');

insert into public.employees (id, name, email, access_level, main_team_id, auth_user_id)
values
  ('80000000-0000-4000-8000-000000000001', 'PR5 Employee', 'pr5.employee@example.com',
   'MEMBER', (select id from teams where slug = 'content'), '70000000-0000-4000-8000-000000000001'),
  ('80000000-0000-4000-8000-000000000002', 'PR5 HOD', 'pr5.hod@example.com',
   'MEMBER', (select id from teams where slug = 'sales'), '70000000-0000-4000-8000-000000000002'),
  ('80000000-0000-4000-8000-000000000003', 'PR5 Manager', 'pr5.manager@example.com',
   'MANAGER', (select id from teams where slug = 'management'), '70000000-0000-4000-8000-000000000003'),
  ('80000000-0000-4000-8000-000000000004', 'PR5 HR Admin', 'pr5.hradmin@example.com',
   'ADMIN', (select id from teams where slug = 'admin'), '70000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000005', 'PR5 Founder', 'pr5.founder@example.com',
   'FOUNDER', (select id from teams where slug = 'management'), '70000000-0000-4000-8000-000000000005'),
  ('80000000-0000-4000-8000-000000000006', 'PR5 Super Admin', 'pr5.superadmin@example.com',
   'SUPER_ADMIN', (select id from teams where slug = 'management'), '70000000-0000-4000-8000-000000000006'),
  ('80000000-0000-4000-8000-000000000007', 'PR5 AI Team Member', 'pr5.aiteam@example.com',
   'MEMBER', (select id from teams where slug = 'ai-automation'), '70000000-0000-4000-8000-000000000007'),
  ('80000000-0000-4000-8000-000000000008', 'PR5 Other Employee', 'pr5.other@example.com',
   'MEMBER', (select id from teams where slug = 'pages'), '70000000-0000-4000-8000-000000000008');

-- "PR5 HOD" leads Sales (not AI & Automation) — proves the new "any HOD" clause,
-- not the existing AI & Automation keeper path.
insert into public.team_leads (team_id, employee_id)
values ((select id from teams where slug = 'sales'), '80000000-0000-4000-8000-000000000002');

-- One tool, created by the plain Employee (to prove the ownership exception on
-- "See tools" is preserved), and its one account (no ownership exception there).
insert into public.tools (id, team_id, name, created_by, status)
values ('90000000-0000-4000-8000-000000000001', (select id from teams where slug = 'content'),
        'PR5 Test Tool', '80000000-0000-4000-8000-000000000001', 'active');
insert into public.tool_accounts (id, tool_id, label, created_by, status)
values ('90000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001',
        'PR5 Test Account', '80000000-0000-4000-8000-000000000001', 'active');

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- ---------------------------------------------------------------------------
-- AP-006 — Tools & Credentials: a plain Employee (not the creator, no HOD, not a
-- keeper) sees NEITHER the tool nor its account — the confirmed vulnerability.
-- A second plain Employee ("PR5 Other Employee") is used here so "creator" below
-- stays a clean case.
-- ---------------------------------------------------------------------------
select pg_temp.act_as('70000000-0000-4000-8000-000000000008');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 0,
  'plain Employee (not creator, no HOD, not keeper): cannot see the tool — AP-006 fixed');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 0,
  'plain Employee (not creator, no HOD, not keeper): cannot see the tool account — AP-006 fixed');
reset role;

-- The tool's own creator still sees it (preserved ownership exception), but not the
-- account (no such exception exists there — matches the original policy's shape).
select pg_temp.act_as('70000000-0000-4000-8000-000000000001');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'the tool''s own creator still sees it (ownership exception preserved)');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 0,
  'the tool''s own creator still cannot see its account (no ownership exception there, unchanged)');
reset role;

-- An HOD of a department that is NOT AI & Automation: the new "any HOD" clause.
select pg_temp.act_as('70000000-0000-4000-8000-000000000002');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'an HOD of any department (not AI & Automation) now sees the tool — the new clause');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'an HOD of any department (not AI & Automation) now sees the tool account');
reset role;

-- Manager (keeper by access level).
select pg_temp.act_as('70000000-0000-4000-8000-000000000003');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'Manager still sees the tool (keeper by access level, unaffected by the fix)');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'Manager still sees the tool account');
reset role;

-- HR Admin (company view).
select pg_temp.act_as('70000000-0000-4000-8000-000000000004');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'HR Admin still sees the tool (company view, unaffected by the fix)');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'HR Admin still sees the tool account');
reset role;

-- Admin / Founder (keeper by access level).
select pg_temp.act_as('70000000-0000-4000-8000-000000000005');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'Admin (Founder) still sees the tool');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'Admin (Founder) still sees the tool account');
reset role;

-- Super Admin (keeper by access level).
select pg_temp.act_as('70000000-0000-4000-8000-000000000006');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'Super Admin still sees the tool');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'Super Admin still sees the tool account');
reset role;

-- A plain AI & Automation team member (keeper via team membership, not access level).
select pg_temp.act_as('70000000-0000-4000-8000-000000000007');
select is((select count(*) from tools where id = '90000000-0000-4000-8000-000000000001')::int, 1,
  'a plain AI & Automation team member still sees the tool (keeper via team membership)');
select is((select count(*) from tool_accounts where id = '90000000-0000-4000-8000-000000000002')::int, 1,
  'a plain AI & Automation team member still sees the tool account');
reset role;

-- ---------------------------------------------------------------------------
-- AP-021 — automation_runs must respect the same team boundary as automations.
-- ---------------------------------------------------------------------------
insert into public.automations (id, name, team_id, trigger_kind, status, target_kind, created_by)
values
  ('a0000000-0000-4000-8000-000000000001', 'PR5 Content automation',
   (select id from teams where slug = 'content'), 'task_status', 'not_started', 'owner',
   '80000000-0000-4000-8000-000000000001'),
  ('a0000000-0000-4000-8000-000000000002', 'PR5 Sales automation',
   (select id from teams where slug = 'sales'), 'task_status', 'not_started', 'owner',
   '80000000-0000-4000-8000-000000000001');
-- automation_runs.id is a bigint identity column, so rows are identified below by
-- automation_id instead of by a chosen id.
insert into public.automation_runs (automation_id, subject_id)
values
  ('a0000000-0000-4000-8000-000000000001', gen_random_uuid()),
  ('a0000000-0000-4000-8000-000000000002', gen_random_uuid());

-- A plain Content-team member sees the Content run, not the Sales run.
select pg_temp.act_as('70000000-0000-4000-8000-000000000001'); -- PR5 Employee, main team = content
select is((select count(*) from automation_runs where automation_id = 'a0000000-0000-4000-8000-000000000001')::int, 1,
  'a Content-team member sees their own team''s automation run');
select is((select count(*) from automation_runs where automation_id = 'a0000000-0000-4000-8000-000000000002')::int, 0,
  'a Content-team member cannot see the Sales team''s automation run — AP-021 fixed');
reset role;

-- HR Admin (company view) sees both.
select pg_temp.act_as('70000000-0000-4000-8000-000000000004');
select is((select count(*) from automation_runs where automation_id = 'a0000000-0000-4000-8000-000000000001')::int, 1,
  'HR Admin (company view) sees the Content team''s automation run');
select is((select count(*) from automation_runs where automation_id = 'a0000000-0000-4000-8000-000000000002')::int, 1,
  'HR Admin (company view) sees the Sales team''s automation run too');
reset role;

select * from finish();
rollback;
