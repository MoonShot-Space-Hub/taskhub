-- Team logins with roles. Admins come from ADMIN_EMAILS (server setting) and from this table;
-- everyone else on the dashboard must be an active member here.
--   admin   - everything, including Import, exports, AI training, WATI fetch and the Team page
--   support - Dashboard, Leads, Calls, Students, Daily sheets (view); updates leads and calls

create table if not exists public.team_members (
  email       text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name        text,
  role        text not null default 'support' check (role in ('admin', 'support')),
  active      boolean not null default true,
  invited_at  timestamptz,
  added_by    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.team_members enable row level security;
revoke all on public.team_members from anon, authenticated;
grant all on public.team_members to service_role;
grant select, insert, update on public.team_members to leadgen_api;
