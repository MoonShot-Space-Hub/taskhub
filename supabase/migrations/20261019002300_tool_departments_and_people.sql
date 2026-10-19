-- =============================================================================
-- MK TaskHub · 2300 · Tools used by many departments; people tagged as "looked after by"
-- Owner (2026-10-19):
--   * One tool can be used by many departments — keep track per department.
--   * "Looked after by" = tags of real people (not free text), so we can always see who
--     handles what. Tag changes go into the account's history.
--   * Nothing is deleted: a removed department / person gets removed_at.
-- =============================================================================

create table public.tool_teams (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references public.tools (id),
  team_id uuid not null references public.teams (id),
  added_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index tool_teams_active_uq on public.tool_teams (tool_id, team_id)
  where removed_at is null;
select public.protect_from_delete('public.tool_teams');

create table public.tool_account_people (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.tool_accounts (id),
  employee_id uuid not null references public.employees (id),
  added_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index tool_account_people_active_uq on public.tool_account_people (account_id, employee_id)
  where removed_at is null;
create index tool_account_people_employee_idx on public.tool_account_people (employee_id)
  where removed_at is null;
select public.protect_from_delete('public.tool_account_people');

-- Every tool starts with the department it already had.
insert into public.tool_teams (tool_id, team_id, added_by, created_at)
select id, team_id, created_by, created_at from public.tools;

-- History may also record who looks after an account.
alter table public.tool_account_events drop constraint if exists tool_account_events_kind_check;
alter table public.tool_account_events
  add constraint tool_account_events_kind_check
  check (kind in ('created', 'status', 'renewal', 'plan', 'price', 'people'));

-- Everyone who can see the tools list sees departments and names (never logins).
alter table public.tool_teams enable row level security;
alter table public.tool_account_people enable row level security;
create policy "See tool departments" on public.tool_teams
  for select to authenticated using (public.current_employee_id() is not null);
create policy "See who looks after accounts" on public.tool_account_people
  for select to authenticated using (public.current_employee_id() is not null);

revoke insert, update, delete, truncate, references, trigger
  on public.tool_teams, public.tool_account_people from authenticated;
revoke all on public.tool_teams, public.tool_account_people from anon;
grant select on public.tool_teams, public.tool_account_people to authenticated;
