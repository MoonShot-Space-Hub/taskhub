-- =============================================================================
-- MK TaskHub · 1100 · Routine, reminders, meetings (+ the 5-minute timer)
-- Owner's request (2026-10-16): daily / weekly / monthly routine that resets by
-- itself, a reminder creator, and a calendar with meetings. Nothing is deleted:
-- routine items are stopped (archived_at), reminders cancelled, meetings cancelled.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Routine: items for one person or a whole team, ticked once per period.
-- ---------------------------------------------------------------------------

create table public.routine_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  due_weekday smallint check (due_weekday between 1 and 6),   -- weekly: Mon=1 … Sat=6
  due_day smallint check (due_day between 1 and 28),          -- monthly: day of month
  employee_id uuid references public.employees (id),          -- for one person …
  team_id uuid references public.teams (id),                  -- … or for everyone in a team
  created_by uuid not null references public.employees (id),
  archived_at timestamptz,                                     -- stopped, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((employee_id is null) <> (team_id is null)),
  check (frequency <> 'weekly' or due_weekday is not null),
  check (frequency <> 'monthly' or due_day is not null)
);
create index routine_items_employee_idx on public.routine_items (employee_id) where archived_at is null;
create index routine_items_team_idx on public.routine_items (team_id) where archived_at is null;

-- One row per person per item per period: '2026-10-16' (day), week's Monday, or '2026-10' (month).
create table public.routine_checks (
  item_id uuid not null references public.routine_items (id),
  employee_id uuid not null references public.employees (id),
  period_key text not null,
  done_at timestamptz,                   -- null = unticked again
  updated_at timestamptz not null default now(),
  primary key (item_id, employee_id, period_key)
);
create index routine_checks_employee_idx on public.routine_checks (employee_id, period_key);

create trigger routine_items_touch before update on public.routine_items
  for each row execute function public.touch_updated_at();
create trigger routine_checks_touch before update on public.routine_checks
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.routine_items');
select public.protect_from_delete('public.routine_checks');

-- ---------------------------------------------------------------------------
-- Reminders use the existing followups table; add repeating reminders.
-- ---------------------------------------------------------------------------

alter table public.followups
  add column repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly'));

-- ---------------------------------------------------------------------------
-- Meetings
-- ---------------------------------------------------------------------------

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  place text not null default '' check (char_length(place) <= 200),          -- e.g. Office
  link text not null default '' check (link = '' or link ~ '^https://'),      -- Meet / Zoom
  agenda text not null default '' check (char_length(agenda) <= 5000),
  notes text not null default '' check (char_length(notes) <= 20000),
  repeat text not null default 'none' check (repeat in ('none', 'weekly', 'monthly')),
  repeated_from uuid references public.meetings (id),
  created_by uuid not null references public.employees (id),
  reminded_at timestamptz,               -- "starts in 10 minutes" sent
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index meetings_starts_idx on public.meetings (starts_at) where cancelled_at is null;
create unique index meetings_repeated_from_idx on public.meetings (repeated_from)
  where repeated_from is not null;

create table public.meeting_attendees (
  meeting_id uuid not null references public.meetings (id),
  employee_id uuid not null references public.employees (id),
  response text not null default 'pending' check (response in ('pending', 'yes', 'no', 'maybe')),
  responded_at timestamptz,
  removed_at timestamptz,
  primary key (meeting_id, employee_id)
);
create index meeting_attendees_employee_idx on public.meeting_attendees (employee_id);

create trigger meetings_touch before update on public.meetings
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.meetings');
select public.protect_from_delete('public.meeting_attendees');

-- Is this person invited to (or the organiser of) the meeting?
create or replace function public.can_see_meeting_for(p_employee uuid, p_meeting uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meetings m
     where m.id = p_meeting
       and (m.created_by = p_employee
            or exists (select 1 from public.meeting_attendees a
                        where a.meeting_id = m.id and a.employee_id = p_employee
                          and a.removed_at is null))
  )
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security: read-only for signed-in people, writes through the server.
-- ---------------------------------------------------------------------------

alter table public.routine_items enable row level security;
alter table public.routine_checks enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_attendees enable row level security;

-- Routine items: mine, my teams', ones I made, teams I lead, or everything for leaders.
create policy "See routine items" on public.routine_items
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or created_by = public.current_employee_id()
    or team_id = any (public.employee_team_ids(public.current_employee_id()))
    or team_id = any (public.lead_team_ids(public.current_employee_id()))
    or public.has_company_view()
  );

-- Ticks: my own, my team members' if I am their HOD, or everything for leaders.
create policy "See routine ticks" on public.routine_checks
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.employee_team_ids(employee_id) && public.lead_team_ids(public.current_employee_id())
    or public.has_company_view()
  );

create policy "See my meetings" on public.meetings
  for select to authenticated
  using (public.can_see_meeting_for(public.current_employee_id(), id));

create policy "See who is invited to my meetings" on public.meeting_attendees
  for select to authenticated
  using (public.can_see_meeting_for(public.current_employee_id(), meeting_id));

revoke insert, update, delete, truncate, references, trigger
  on public.routine_items, public.routine_checks, public.meetings, public.meeting_attendees
  from authenticated;
revoke all
  on public.routine_items, public.routine_checks, public.meetings, public.meeting_attendees
  from anon;
grant select
  on public.routine_items, public.routine_checks, public.meetings, public.meeting_attendees
  to authenticated;
revoke execute on function public.can_see_meeting_for(uuid, uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- The 5-minute timer (free, inside Supabase): pg_cron calls the app's
-- /api/cron/tick, which sends reminders, "meeting in 10 minutes", the 9:30
-- routine list and the 6 pm check-in. The shared secret is kept in Supabase
-- Vault under the name 'cron_secret' (set once by `npm run set-cron-secret`,
-- never in git); until it is set the call is refused by the app and nothing happens.
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.call_app_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://taskhub-six-eta.vercel.app/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret,
                                  'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.call_app_tick() from public, anon, authenticated;

select cron.schedule('taskhub-tick', '*/5 * * * *', 'select public.call_app_tick()');
