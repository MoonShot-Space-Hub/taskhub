-- =============================================================================
-- MK TaskHub · 5600 · Super Admin "switch view" (owner, 2026-11-24)
-- The Super Admin may act as another active, non-hidden person — not another Super
-- Admin and not SYSTEM — to actually help them, fully (read and write), until they
-- switch back. Nothing in task_history, messages etc. is changed: a row made while
-- switched shows the person switched to, exactly as if they had done it themselves.
-- The full record of who switched to whom and when is this one new table, kept
-- forever (append-only: ended_at may be set once, never deleted).
--
-- The only two functions this touches: current_employee_id() (used everywhere by
-- Row Level Security — now resolves to the person switched to, while a switch is
-- active) and a new my_impersonation_status() the app uses for the "Viewing as …"
-- banner and to end a switch, which always reports the REAL signed-in person,
-- switch or not.
-- =============================================================================

create table public.impersonation_sessions (
  id uuid primary key default gen_random_uuid(),
  super_admin_id uuid not null references public.employees (id),
  acting_as_id uuid not null references public.employees (id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (super_admin_id <> acting_as_id)
);
-- One active switch at a time per Super Admin.
create unique index impersonation_sessions_active_idx
  on public.impersonation_sessions (super_admin_id) where ended_at is null;
create index impersonation_sessions_acting_as_idx on public.impersonation_sessions (acting_as_id);
select public.protect_from_delete('public.impersonation_sessions');

-- Always the real signed-in person, ignoring any active switch (for the table's own
-- RLS below, so a switch never locks the Super Admin out of reading this table).
create or replace function public.real_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.employees e
  where e.auth_user_id = (select auth.uid()) and e.active
$$;
revoke execute on function public.real_employee_id() from public, anon;
grant execute on function public.real_employee_id() to authenticated;

alter table public.impersonation_sessions enable row level security;
create policy "Super Admin reads impersonation sessions" on public.impersonation_sessions
  for select to authenticated
  using (public.employee_level(public.real_employee_id()) = 'SUPER_ADMIN');
revoke insert, update, delete, truncate, references, trigger on public.impersonation_sessions
  from authenticated;
revoke all on public.impersonation_sessions from anon;
grant select on public.impersonation_sessions to authenticated;

-- The one function every Row Level Security policy in the app already calls.
-- Unchanged for everyone except a Super Admin with an active, un-ended switch: for
-- them, every read now behaves as the person they are acting as.
create or replace function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.acting_as_id
       from public.impersonation_sessions s
       join public.employees e on e.id = s.super_admin_id
       join public.employees ea on ea.id = s.acting_as_id
      where e.auth_user_id = (select auth.uid()) and e.active and ea.active
        and s.ended_at is null
      limit 1),
    (select e.id from public.employees e
      where e.auth_user_id = (select auth.uid()) and e.active)
  )
$$;

-- The app's one read of "am I switched, and to whom" — the real person, always.
create or replace function public.my_impersonation_status()
returns table (real_id uuid, real_name text, acting_as_id uuid, acting_as_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.name, s.acting_as_id, ea.name
    from public.employees e
    left join public.impersonation_sessions s
      on s.super_admin_id = e.id and s.ended_at is null
    left join public.employees ea on ea.id = s.acting_as_id
   where e.auth_user_id = (select auth.uid()) and e.active
$$;
revoke execute on function public.my_impersonation_status() from public, anon;
grant execute on function public.my_impersonation_status() to authenticated;
