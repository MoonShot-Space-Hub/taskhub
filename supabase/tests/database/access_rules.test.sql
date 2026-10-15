-- =============================================================================
-- Database rule tests (pgTAP). Run with:  npm run test:db
-- Everything happens inside one transaction and is rolled back at the end, so the
-- database is left untouched. Uses its own FAKE people (example.com).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values
  ('10000000-0000-4000-8000-000000000001', 't.founder@example.com', 'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000003', 't.admin@example.com',   'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000004', 't.lead@example.com',    'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000005', 't.member@example.com',  'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000006', 't.other@example.com',   'authenticated', 'authenticated');

-- Employees are created after the auth users, so link them explicitly.
insert into public.employees (id, name, email, access_level, main_team_id, auth_user_id)
values
  ('20000000-0000-4000-8000-000000000001', 'T Founder', 't.founder@example.com', 'FOUNDER',
   (select id from teams where slug = 'management'), '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000003', 'T Admin', 't.admin@example.com', 'ADMIN',
   (select id from teams where slug = 'admin'), '10000000-0000-4000-8000-000000000003'),
  ('20000000-0000-4000-8000-000000000004', 'T Lead', 't.lead@example.com', 'MEMBER',
   (select id from teams where slug = 'content'), '10000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000005', 'T Member', 't.member@example.com', 'MEMBER',
   (select id from teams where slug = 'content'), '10000000-0000-4000-8000-000000000005'),
  ('20000000-0000-4000-8000-000000000006', 'T Other', 't.other@example.com', 'MEMBER',
   (select id from teams where slug = 'sales'), '10000000-0000-4000-8000-000000000006');

insert into public.team_leads (team_id, employee_id)
values ((select id from teams where slug = 'content'), '20000000-0000-4000-8000-000000000004');

insert into public.tasks (id, title, owner_id, created_by, team_id, due_date)
values
  ('30000000-0000-4000-8000-000000000001', 'Content task',
   '20000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004',
   (select id from teams where slug = 'content'), ist_today()),
  ('30000000-0000-4000-8000-000000000002', 'Sales task',
   '20000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000006',
   (select id from teams where slug = 'sales'), ist_today());

-- Helper: act as a signed-in employee for the next statements.
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.act_as_server(p_actor uuid) returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select set_config('request.headers', json_build_object('x-actor-employee-id', p_actor)::text, true);
$$;

-- ---------------------------------------------------------------------------
-- 1. Members and their team's tasks (setting on / off), read-only
-- ---------------------------------------------------------------------------
update app_settings set value = 'true' where key = 'members_see_team_tasks';
select pg_temp.act_as('10000000-0000-4000-8000-000000000005');
select is((select count(*) from tasks where id = '30000000-0000-4000-8000-000000000001')::int, 1,
  'member sees own team''s task when the setting is on');
select is((select count(*) from tasks where id = '30000000-0000-4000-8000-000000000002')::int, 0,
  'member never sees another team''s task');
select throws_ok(
  $$update tasks set title = 'hacked' where id = '30000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'member cannot write tasks directly (read-only)');
select throws_ok(
  $$insert into tasks (title, owner_id, created_by, team_id, due_date)
    values ('x', '20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005',
            (select id from teams where slug = 'content'), current_date)$$,
  '42501', null, 'member cannot insert tasks directly');
reset role;

update app_settings set value = 'false' where key = 'members_see_team_tasks';
select pg_temp.act_as('10000000-0000-4000-8000-000000000005');
select is((select count(*) from tasks where id = '30000000-0000-4000-8000-000000000001')::int, 0,
  'member does not see team task when the setting is off');
reset role;

select pg_temp.act_as('10000000-0000-4000-8000-000000000004');
select is((select count(*) from tasks where id = '30000000-0000-4000-8000-000000000001')::int, 1,
  'lead still sees their team''s task when the setting is off');
reset role;

select pg_temp.act_as('10000000-0000-4000-8000-000000000003');
select is((select count(*) from tasks)::int >= 2, true, 'admin sees all tasks');
reset role;
update app_settings set value = 'true' where key = 'members_see_team_tasks';

-- ---------------------------------------------------------------------------
-- 2. Who may assign to whom
-- ---------------------------------------------------------------------------
select ok(can_assign_to_for('20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000005'),
  'member may give a task to themselves');
select ok(not can_assign_to_for('20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000004'),
  'member may not give a task to a teammate');
select ok(can_assign_to_for('20000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000005'),
  'lead may give a task to a member of their team');
select ok(not can_assign_to_for('20000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000006'),
  'lead may not give a task to someone in another team');
select ok(not can_assign_to_for('20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001'),
  'admin may not give a task to a founder');
select ok(can_assign_to_for('20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000006'),
  'founder may give a task to anyone');

-- ---------------------------------------------------------------------------
-- 3. Access levels: admins cannot grant FOUNDER (or MANAGER)
-- ---------------------------------------------------------------------------
select pg_temp.act_as_server('20000000-0000-4000-8000-000000000003');
select throws_ok(
  $$update employees set access_level = 'FOUNDER' where id = '20000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'admin cannot grant FOUNDER');
select throws_ok(
  $$update employees set access_level = 'MANAGER' where id = '20000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'admin cannot grant MANAGER');
select lives_ok(
  $$update employees set access_level = 'ADMIN' where id = '20000000-0000-4000-8000-000000000005'$$,
  'admin can grant ADMIN');
update employees set access_level = 'MEMBER' where id = '20000000-0000-4000-8000-000000000005';
select pg_temp.act_as_server('20000000-0000-4000-8000-000000000005');
select throws_ok(
  $$update employees set access_level = 'ADMIN' where id = '20000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'member cannot change access levels');
select set_config('request.jwt.claims', '', true);
select set_config('request.headers', '', true);

-- ---------------------------------------------------------------------------
-- 4. Nothing is ever deleted
-- ---------------------------------------------------------------------------
select throws_ok($$delete from tasks where id = '30000000-0000-4000-8000-000000000001'$$,
  'P0001', null, 'deleting a task is rejected');
select throws_ok($$delete from employees where id = '20000000-0000-4000-8000-000000000006'$$,
  'P0001', null, 'deleting a person is rejected');
select throws_ok($$delete from task_history$$, 'P0001', null, 'deleting history is rejected');
select throws_ok($$truncate tasks cascade$$, 'P0001', null, 'emptying tasks is rejected');

-- ---------------------------------------------------------------------------
-- 5. History is written automatically
-- ---------------------------------------------------------------------------
update tasks set status = 'in_progress' where id = '30000000-0000-4000-8000-000000000001';
select is(
  (select actor_label from task_history
   where task_id = '30000000-0000-4000-8000-000000000001' and field = 'status'
   order by id desc limit 1),
  'Manual', 'a direct database edit is recorded as Manual');

select pg_temp.act_as_server('20000000-0000-4000-8000-000000000004');
update tasks set due_date = due_date + 1 where id = '30000000-0000-4000-8000-000000000001';
select is(
  (select actor_id from task_history
   where task_id = '30000000-0000-4000-8000-000000000001' and field = 'due_date'
   order by id desc limit 1),
  '20000000-0000-4000-8000-000000000004'::uuid, 'a server edit records the acting employee');
select set_config('request.jwt.claims', '', true);
select set_config('request.headers', '', true);
select throws_ok($$update task_history set new_value = 'x'$$, 'P0001', null,
  'history cannot be changed');

-- ---------------------------------------------------------------------------
-- 6. Notifications: only read_at may change
-- ---------------------------------------------------------------------------
insert into notifications (id, employee_id, kind, title)
values ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000005', 'test', 'Hello');
select lives_ok(
  $$update notifications set read_at = now() where id = '40000000-0000-4000-8000-000000000001'$$,
  'a notification can be marked read');
select throws_ok(
  $$update notifications set title = 'changed' where id = '40000000-0000-4000-8000-000000000001'$$,
  'P0001', null, 'other notification fields cannot change');

-- ---------------------------------------------------------------------------
-- 7. Chats: only members can read
-- ---------------------------------------------------------------------------
insert into messages (conversation_id, sender_id, body)
select id, '20000000-0000-4000-8000-000000000004', 'Content team only'
from conversations where kind = 'team' and team_id = (select id from teams where slug = 'content');

select pg_temp.act_as('10000000-0000-4000-8000-000000000006');
select is((select count(*) from messages where body = 'Content team only')::int, 0,
  'someone outside the team cannot read the team chat');
reset role;

select pg_temp.act_as('10000000-0000-4000-8000-000000000005');
select is((select count(*) from messages where body = 'Content team only')::int, 1,
  'a team member can read the team chat');
reset role;

select * from finish();
rollback;
