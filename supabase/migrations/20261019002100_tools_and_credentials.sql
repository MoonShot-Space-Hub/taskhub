-- =============================================================================
-- MK TaskHub · 2100 · Tools & Credentials (one company page, run by AI Automation)
-- Owner (2026-10-19):
--   * One page with ALL the tools the company uses. Everyone sees the list (names,
--     links, which accounts exist) — never the passwords.
--   * A tool can have MANY accounts; each account has its own login, plan, price and
--     renewal (tool_accounts). Logins live in Supabase Vault only.
--   * See logins directly: the AI Automation team, the Manager (Devang), Admins and
--     the Super Admin ("tools keepers"). Everyone else asks; a keeper approves; access
--     lasts until it is taken back.
--   * Nothing is deleted: tools and accounts are archived.
-- =============================================================================

-- Which team runs the tools page (AI Automation). Admins can point it elsewhere later.
insert into public.app_settings (key, value, description)
select 'tools_team', to_jsonb(t.id::text), 'Team that runs Tools & Credentials'
from public.teams t
where t.name = 'AI Automation'
on conflict (key) do nothing;

create or replace function public.tools_team_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(value #>> '{}', '')::uuid from public.app_settings where key = 'tools_team'
$$;

-- Tools keepers: AI Automation team (main, extra or HOD), Manager, Admins, Super Admin.
create or replace function public.is_tools_keeper_for(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee
      and e.active
      and (
        e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER')
        or public.tools_team_id() = any (public.employee_team_ids(e.id))
        or public.tools_team_id() = any (public.lead_team_ids(e.id))
      )
  )
$$;

create or replace function public.is_tools_keeper()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_tools_keeper_for(public.current_employee_id())
$$;

-- Links from the sheet may be http:// too.
alter table public.tools drop constraint if exists tools_website_check;
alter table public.tools
  add constraint tools_website_check check (website = '' or website ~* '^https?://');

-- ---------------------------------------------------------------------------
-- Accounts of a tool
-- ---------------------------------------------------------------------------
create table public.tool_accounts (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references public.tools (id),
  label text not null check (char_length(label) between 1 and 200),     -- "Main", an email, a number
  login_url text not null default '' check (login_url = '' or login_url ~* '^https?://'),
  auth_type text not null default '' check (char_length(auth_type) <= 100), -- OTP, Google sign-in…
  plan text not null default '' check (char_length(plan) <= 120),
  price_amount numeric(12, 2) check (price_amount is null or price_amount >= 0),
  price_period text not null default 'month'
    check (price_period in ('month', 'year', 'one_time', 'free')),
  renewal_date date,
  credits text not null default '' check (char_length(credits) <= 120),
  managed_by text not null default '' check (char_length(managed_by) <= 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  has_login boolean not null default false,          -- a login is stored in Vault
  status text not null default 'active' check (status in ('active', 'archived')),
  renewal_alerted_for date,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tool_accounts_tool_idx on public.tool_accounts (tool_id) where status = 'active';

create trigger tool_accounts_touch before update on public.tool_accounts
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.tool_accounts');

-- Which account's login was shown (older rows: whole tool).
alter table public.tool_reveals add column account_id uuid references public.tool_accounts (id);

-- Account logins in Vault: user id, password, other details (client id, backup codes…).
create or replace function public.tool_account_login_set(
  p_account uuid, p_username text, p_password text, p_extra text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := 'tool_account_login:' || p_account::text;
  v_value text := json_build_object(
    'u', coalesce(p_username, ''), 'p', coalesce(p_password, ''), 'x', coalesce(p_extra, '')
  )::text;
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    perform vault.create_secret(v_value, v_name, 'MK TaskHub tool account login');
  else
    perform vault.update_secret(v_id, v_value);
  end if;
  update public.tool_accounts
     set has_login = (coalesce(p_username, '') <> '' or coalesce(p_password, '') <> ''
                      or coalesce(p_extra, '') <> '')
   where id = p_account;
end;
$$;

create or replace function public.tool_account_login_get(p_account uuid)
returns table (username text, password text, extra text)
language sql
stable
security definer
set search_path = ''
as $$
  select (s.decrypted_secret::json ->> 'u'),
         (s.decrypted_secret::json ->> 'p'),
         coalesce(s.decrypted_secret::json ->> 'x', '')
  from vault.decrypted_secrets s
  where s.name = 'tool_account_login:' || p_account::text
$$;

revoke execute on function public.tool_account_login_set(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.tool_account_login_get(uuid) from public, anon, authenticated;
grant execute on function public.tool_account_login_set(uuid, text, text, text) to service_role;
grant execute on function public.tool_account_login_get(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security: everyone sees the list; keepers see requests and the record
-- ---------------------------------------------------------------------------
alter table public.tool_accounts enable row level security;

drop policy if exists "See tools" on public.tools;
create policy "See tools" on public.tools
  for select to authenticated
  using (
    status = 'active'
    or created_by = public.current_employee_id()
    or public.is_tools_keeper()
    or public.has_company_view()
  );

create policy "See tool accounts" on public.tool_accounts
  for select to authenticated
  using (
    (status = 'active' and exists (select 1 from public.tools t
                                    where t.id = tool_id and t.status = 'active'))
    or public.is_tools_keeper()
  );

drop policy if exists "See tool access" on public.tool_access;
create policy "See tool access" on public.tool_access
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.is_tools_keeper()
    or public.has_company_view()
  );

drop policy if exists "See login record" on public.tool_reveals;
create policy "See login record" on public.tool_reveals
  for select to authenticated
  using (public.is_tools_keeper() or public.has_company_view());

revoke insert, update, delete, truncate, references, trigger on public.tool_accounts from authenticated;
revoke all on public.tool_accounts from anon;
grant select on public.tool_accounts to authenticated;
