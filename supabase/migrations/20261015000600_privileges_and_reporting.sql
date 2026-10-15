-- =============================================================================
-- MK TaskHub · 0600 · Privileges and reporting views
-- 1. Signed-in users (authenticated) may only SELECT, and only through RLS.
--    Visitors who are not signed in (anon) get nothing. All writes go through
--    the server with the service-role key.
-- 2. A read-only "reporting" schema for Power BI (see docs/power-bi.md).
-- =============================================================================

revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from authenticated;

-- Functions that change data are for the server and triggers only. (Read-only access
-- helpers stay callable because the RLS policies use them.)
revoke execute on function public.join_conversation(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.ensure_team_conversations() from public, anon, authenticated;
revoke execute on function public.sync_employee_conversations(uuid) from public, anon, authenticated;
revoke execute on function public.protect_from_delete(regclass) from public, anon, authenticated;
revoke execute on function public.protect_append_only(regclass) from public, anon, authenticated;
revoke execute on function public.approver_for(uuid) from public, anon;
revoke execute on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;

-- ---------------------------------------------------------------------------
-- Reporting views (no emails, no hidden accounts, no message text)
-- ---------------------------------------------------------------------------

create schema if not exists reporting;
comment on schema reporting is 'Read-only views for Power BI. Never write here.';

create view reporting.teams as
select t.id as team_id, t.name as team, t.sort_order
from public.teams t
where not t.is_hidden;

create view reporting.people as
select e.id as person_id, e.employee_code, e.name, e.access_level::text as access_level,
       t.name as main_team, e.active, e.last_seen_at, e.created_at
from public.employees e
join public.teams t on t.id = e.main_team_id
where not e.is_hidden;

create view reporting.tasks as
select k.id as task_id, k.code, k.title, k.status::text as status, k.priority::text as priority,
       k.progress, k.source::text as source, k.due_date, t.name as team,
       o.name as owner, c.name as given_by,
       k.created_at, k.done_at, k.cancelled_at, k.last_update_at,
       (k.status = 'done' and (k.done_at at time zone 'Asia/Kolkata')::date <= k.due_date) as done_on_time,
       (k.status not in ('done', 'cancelled') and k.due_date < public.ist_today()) as overdue,
       k.risk_level
from public.tasks k
join public.teams t on t.id = k.team_id
join public.employees o on o.id = k.owner_id
join public.employees c on c.id = k.created_by;

create view reporting.task_changes as
select h.id as change_id, h.task_id, h.field, h.old_value, h.new_value,
       coalesce(e.name, nullif(h.actor_label, ''), 'Unknown') as changed_by, h.created_at
from public.task_history h
left join public.employees e on e.id = h.actor_id;

create view reporting.approvals as
select a.id as approval_id, a.kind::text as kind, a.status::text as status,
       r.name as requested_by, ap.name as approver, t.name as team_asked,
       a.requested_due_date, a.created_at, a.decided_at
from public.approvals a
join public.employees r on r.id = a.requested_by
left join public.employees ap on ap.id = a.approver_id
left join public.teams t on t.id = a.team_id;

create view reporting.ai_usage as
select date_trunc('month', r.created_at)::date as month, r.feature, r.provider::text as provider,
       r.model, e.name as person, count(*) as runs,
       sum(r.input_tokens) as input_tokens, sum(r.output_tokens) as output_tokens,
       sum(r.cost_usd) as cost_usd
from public.ai_runs r
left join public.employees e on e.id = r.employee_id
group by 1, 2, 3, 4, 5;

revoke all on schema reporting from anon, authenticated;
revoke all on all tables in schema reporting from anon, authenticated;
