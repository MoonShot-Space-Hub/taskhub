-- =============================================================================
-- FAKE sample data for development and tests ONLY.
-- Never load this into the production project, and never put real people here.
-- All emails use the reserved example.com domain.
-- =============================================================================

insert into public.employees (id, employee_code, name, email, access_level, main_team_id, language)
select v.id::uuid, v.code, v.name, v.email, v.level::public.access_level,
       (select id from public.teams where slug = v.team), v.lang
from (values
  ('00000000-0000-4000-8000-000000000001', 'F001', 'Asha Founder',   'asha.founder@example.com',   'FOUNDER', 'management', 'en'),
  ('00000000-0000-4000-8000-000000000002', 'M001', 'Mohan Manager',  'mohan.manager@example.com',  'MANAGER', 'management', 'en'),
  ('00000000-0000-4000-8000-000000000003', 'A001', 'Anita Admin',    'anita.admin@example.com',    'ADMIN',   'admin',      'mr'),
  ('00000000-0000-4000-8000-000000000004', 'C001', 'Leela Lead',     'leela.lead@example.com',     'MEMBER',  'content',    'hi'),
  ('00000000-0000-4000-8000-000000000005', 'C002', 'Ravi Member',    'ravi.member@example.com',    'MEMBER',  'content',    'en'),
  ('00000000-0000-4000-8000-000000000006', 'S001', 'Sara Sales',     'sara.sales@example.com',     'MEMBER',  'sales',      'en'),
  ('00000000-0000-4000-8000-000000000007', 'D001', 'Dev Ads',        'dev.ads@example.com',        'MEMBER',  'ads',        'mr'),
  ('00000000-0000-4000-8000-000000000008', 'X001', 'System Account', 'system@example.com',         'SYSTEM',  'system',     'en')
) as v(id, code, name, email, level, team, lang);

update public.employees set is_hidden = true where email = 'system@example.com';
update public.employees set reports_to = '00000000-0000-4000-8000-000000000002'
where access_level = 'MEMBER';

-- Dev Ads also works with Sales (extra team), Leela leads Content.
insert into public.employee_teams (employee_id, team_id)
select '00000000-0000-4000-8000-000000000007', id from public.teams where slug = 'sales';

insert into public.team_leads (team_id, employee_id)
select id, '00000000-0000-4000-8000-000000000004' from public.teams where slug = 'content';

-- A few tasks, created "by the server" so history records a real actor.
insert into public.tasks (title, owner_id, created_by, team_id, due_date, priority, status, progress)
select v.title, v.owner::uuid, v.creator::uuid, (select id from public.teams where slug = v.team),
       public.ist_today() + v.days, v.priority::public.task_priority,
       v.status::public.task_status, v.progress
from (values
  ('Write reel script for Diwali offer', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004', 'content', 0,  'high',   'in_progress', 40),
  ('Edit podcast episode 12',           '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004', 'content', -2, 'medium', 'not_started', 0),
  ('Plan next week''s posts',           '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', 'content', 3,  'medium', 'not_started', 0),
  ('Call back 10 warm leads',           '00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', 'sales',   1,  'high',   'blocked',     20),
  ('New ad set for webinar',            '00000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000002', 'ads',     5,  'low',    'not_started', 0),
  ('Monthly payroll check',             '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'admin',   -1, 'medium', 'done',        100)
) as v(title, owner, creator, team, days, priority, status, progress);

update public.tasks set blocker = 'Waiting for the new price list'
where title = 'Call back 10 warm leads';
