-- =============================================================================
-- MK TaskHub · 1600 · Department tools and their logins
-- Owner (2026-10-17): each team's tools (Canva, Meta Ads, …) with price, renewal and
-- the shared login. Employees ask their HOD for access; the HOD approves for a day,
-- a week or always; then the login can be shown (and every showing is recorded).
--   * Passwords are kept ENCRYPTED in Supabase Vault (name 'tool_login:<tool id>'),
--     never in a normal table. Only the server can read them, through
--     tool_login_get(), after checking permissions.
--   * Who may see a password: the HOD of that team and the Super Admin, or someone
--     whose access request was approved and has not run out.
--   * Nothing is deleted: tools are archived, requests are declined / expire.
-- =============================================================================

create table public.tools (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  name text not null check (char_length(name) between 1 and 120),
  website text not null default '' check (website = '' or website ~ '^https://'),
  plan text not null default '' check (char_length(plan) <= 120),
  price_amount numeric(12, 2) check (price_amount is null or price_amount >= 0),
  price_period text not null default 'month'
    check (price_period in ('month', 'year', 'one_time', 'free')),
  renewal_date date,
  seats integer check (seats is null or seats between 0 and 10000),
  owner_id uuid references public.employees (id),     -- who pays / looks after it
  notes text not null default '' check (char_length(notes) <= 2000),
  has_login boolean not null default false,           -- a login is stored in Vault
  status text not null default 'active'
    check (status in ('active', 'suggested', 'declined', 'archived')),
  reason text not null default '' check (char_length(reason) <= 1000), -- why (suggestions)
  created_by uuid not null references public.employees (id),
  decided_by uuid references public.employees (id),
  decided_at timestamptz,
  renewal_alerted_for date,                            -- renewal alert already sent for this date
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tools_team_idx on public.tools (team_id, status);

create table public.tool_access (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references public.tools (id),
  employee_id uuid not null references public.employees (id),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'expired', 'revoked')),
  reason text not null default '' check (char_length(reason) <= 500),
  duration text check (duration in ('day', 'week', 'always')),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.employees (id),
  decided_at timestamptz,
  decision_note text not null default '' check (char_length(decision_note) <= 500),
  expires_at timestamptz,                             -- null with 'always'
  escalated_at timestamptz,                           -- sent on to the manager
  updated_at timestamptz not null default now()
);
create index tool_access_tool_idx on public.tool_access (tool_id, status);
create index tool_access_employee_idx on public.tool_access (employee_id, status);
create unique index tool_access_one_pending on public.tool_access (tool_id, employee_id)
  where status = 'pending';

-- Every time a login is shown: who, which tool, when.
create table public.tool_reveals (
  id bigint generated always as identity primary key,
  tool_id uuid not null references public.tools (id),
  employee_id uuid not null references public.employees (id),
  created_at timestamptz not null default now()
);
create index tool_reveals_tool_idx on public.tool_reveals (tool_id, created_at desc);

create trigger tools_touch before update on public.tools
  for each row execute function public.touch_updated_at();
create trigger tool_access_touch before update on public.tool_access
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.tools');
select public.protect_from_delete('public.tool_access');
select public.protect_append_only('public.tool_reveals');

-- ---------------------------------------------------------------------------
-- Encrypted logins in Vault. Server only (service role); never callable by people.
-- ---------------------------------------------------------------------------

create or replace function public.tool_login_set(p_tool uuid, p_username text, p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := 'tool_login:' || p_tool::text;
  v_value text := json_build_object('u', coalesce(p_username, ''), 'p', coalesce(p_password, ''))::text;
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    perform vault.create_secret(v_value, v_name, 'MK TaskHub tool login');
  else
    perform vault.update_secret(v_id, v_value);
  end if;
  update public.tools set has_login = true where id = p_tool;
end;
$$;

create or replace function public.tool_login_get(p_tool uuid)
returns table (username text, password text)
language sql
stable
security definer
set search_path = ''
as $$
  select (s.decrypted_secret::json ->> 'u'), (s.decrypted_secret::json ->> 'p')
  from vault.decrypted_secrets s
  where s.name = 'tool_login:' || p_tool::text
$$;

revoke execute on function public.tool_login_set(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.tool_login_get(uuid) from public, anon, authenticated;
grant execute on function public.tool_login_set(uuid, text, text) to service_role;
grant execute on function public.tool_login_get(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security (read-only for people; the server writes)
-- ---------------------------------------------------------------------------

alter table public.tools enable row level security;
alter table public.tool_access enable row level security;
alter table public.tool_reveals enable row level security;

-- Tools of my teams (and teams I lead); everything for leaders; my own suggestions.
create policy "See tools" on public.tools
  for select to authenticated
  using (
    team_id = any (public.employee_team_ids(public.current_employee_id()))
    or team_id = any (public.lead_team_ids(public.current_employee_id()))
    or created_by = public.current_employee_id()
    or public.has_company_view()
  );

-- My requests; requests for tools of teams I lead; everything for leaders.
create policy "See tool access" on public.tool_access
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or exists (select 1 from public.tools t
                where t.id = tool_id
                  and t.team_id = any (public.lead_team_ids(public.current_employee_id())))
    or public.has_company_view()
  );

-- The record of shown logins: HODs of that team and leaders.
create policy "See login record" on public.tool_reveals
  for select to authenticated
  using (
    exists (select 1 from public.tools t
             where t.id = tool_id
               and t.team_id = any (public.lead_team_ids(public.current_employee_id())))
    or public.has_company_view()
  );

revoke insert, update, delete, truncate, references, trigger
  on public.tools, public.tool_access, public.tool_reveals from authenticated;
revoke all on public.tools, public.tool_access, public.tool_reveals from anon;
grant select on public.tools, public.tool_access, public.tool_reveals to authenticated;

-- Requests and answers show up live (HOD's screen, requester's screen).
alter publication supabase_realtime add table public.tool_access;
