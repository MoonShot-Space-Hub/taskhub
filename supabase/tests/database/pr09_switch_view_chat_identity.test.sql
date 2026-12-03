-- =============================================================================
-- PR-09 (AP-007) regression test: my_conversation_membership() must resolve the
-- ACTING employee (the one Switch View is showing) during an active impersonation
-- session, not the raw signed-in auth user — the exact bug loadMessagesPage() had,
-- where a Super Admin's own "Delete chat" state leaked into the view of whoever they
-- were switched to. Run with:  npm run test:db
-- Everything happens inside one transaction and is rolled back at the end, so the
-- database is left untouched. Uses its own FAKE people (example.com).
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

-- ---------------------------------------------------------------------------
-- Fixtures: a Super Admin and a Member, a group chat both belong to, and a
-- "Delete chat" state that differs between them so the test can tell whose row
-- came back. No Switch View session exists yet — added later, after the first
-- two assertions, so "no active switch" is genuinely tested first.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values
  ('40000000-0000-4000-8000-000000000001', 'pr9.superadmin@example.com', 'authenticated', 'authenticated'),
  ('40000000-0000-4000-8000-000000000002', 'pr9.member@example.com',     'authenticated', 'authenticated');

insert into public.employees (id, name, email, access_level, main_team_id, auth_user_id)
values
  ('50000000-0000-4000-8000-000000000001', 'PR9 Super Admin', 'pr9.superadmin@example.com',
   'SUPER_ADMIN', (select id from teams where slug = 'management'), '40000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002', 'PR9 Member', 'pr9.member@example.com',
   'MEMBER', (select id from teams where slug = 'content'), '40000000-0000-4000-8000-000000000002');

insert into public.conversations (id, kind, title, created_by)
values ('60000000-0000-4000-8000-000000000001', 'group', 'PR9 test group',
        '50000000-0000-4000-8000-000000000001');

-- The Super Admin cleared the chat for themselves; the Member did not.
insert into public.conversation_members (conversation_id, employee_id, cleared_at)
values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', now()),
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', null);

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- ---------------------------------------------------------------------------
-- 1. No active Switch View: the Super Admin's own row comes back (sanity check).
-- ---------------------------------------------------------------------------
select pg_temp.act_as('40000000-0000-4000-8000-000000000001');
select is(
  (select employee_id from my_conversation_membership('60000000-0000-4000-8000-000000000001')),
  '50000000-0000-4000-8000-000000000001'::uuid,
  'no active switch: resolves to the real signed-in Super Admin'
);
select is(
  (select cleared_at from my_conversation_membership('60000000-0000-4000-8000-000000000001')) is not null,
  true,
  'no active switch: sees the Super Admin''s own cleared_at (chat is cleared for them)'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. Switch View active (Super Admin acting as the Member): must resolve to the
--    MEMBER's own row, not the Super Admin's — this is the exact bug being fixed.
--    Inserted as this script's own privileged role (not `authenticated`, which has
--    INSERT revoked on this table by design — only the server/service role ever
--    starts a real switch).
-- ---------------------------------------------------------------------------
insert into public.impersonation_sessions (super_admin_id, acting_as_id)
values ('50000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002');

select pg_temp.act_as('40000000-0000-4000-8000-000000000001'); -- still the real Super Admin's own auth session
select is(
  (select employee_id from my_conversation_membership('60000000-0000-4000-8000-000000000001')),
  '50000000-0000-4000-8000-000000000002'::uuid,
  'Switch View active: resolves to the MEMBER being viewed, not the real Super Admin (the FUNC-011/AP-007 bug)'
);
select is(
  (select cleared_at from my_conversation_membership('60000000-0000-4000-8000-000000000001')) is null,
  true,
  'Switch View active: sees the MEMBER''s own cleared_at (chat is NOT cleared for them), not the Super Admin''s'
);
reset role;

select * from finish();
rollback;
