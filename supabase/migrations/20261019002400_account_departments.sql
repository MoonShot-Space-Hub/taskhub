-- =============================================================================
-- MK TaskHub · 2400 · Which department uses which account; renewal reminder times
-- Owner (2026-10-19):
--   * One tool, many accounts: tag each account with the department(s) using it.
--     Renewal reminders go to the HODs of those departments (+ AI Automation, Devang).
--   * Reminders: the day before at 11:00, the day before at 18:00, and on the renewal
--     day at 11:00 (India time).
-- =============================================================================

create table public.tool_account_teams (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.tool_accounts (id),
  team_id uuid not null references public.teams (id),
  added_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index tool_account_teams_active_uq on public.tool_account_teams (account_id, team_id)
  where removed_at is null;
select public.protect_from_delete('public.tool_account_teams');

-- Existing accounts start with their tool's main department.
insert into public.tool_account_teams (account_id, team_id, added_by, created_at)
select a.id, t.team_id, a.created_by, a.created_at
from public.tool_accounts a
join public.tools t on t.id = a.tool_id;

-- Reminder markers (renewal date each was sent for). renewal_alert_1d = day before 11:00.
alter table public.tool_accounts
  add column renewal_alert_eve date,  -- day before 18:00
  add column renewal_alert_day date;  -- on the day 11:00

-- History may record department changes of an account.
alter table public.tool_account_events drop constraint if exists tool_account_events_kind_check;
alter table public.tool_account_events
  add constraint tool_account_events_kind_check
  check (kind in ('created', 'status', 'renewal', 'plan', 'price', 'people', 'teams'));

alter table public.tool_account_teams enable row level security;
create policy "See account departments" on public.tool_account_teams
  for select to authenticated using (public.current_employee_id() is not null);
revoke insert, update, delete, truncate, references, trigger on public.tool_account_teams from authenticated;
revoke all on public.tool_account_teams from anon;
grant select on public.tool_account_teams to authenticated;
