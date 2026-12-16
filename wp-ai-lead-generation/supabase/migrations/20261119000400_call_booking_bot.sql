-- WhatsApp call-booking bot: when someone asks for a call, our API asks for name, topic, program,
-- day and time through WATI and books it on the Calls page. The customer never picks a team
-- member - the team assigns one. One row per booking conversation.

create table if not exists public.call_booking_sessions (
  id          bigint generated always as identity primary key,
  phone10     text not null check (phone10 ~ '^\d{10}$'),
  wa_digits   text not null check (wa_digits ~ '^\d{10,15}$'),
  status      text not null default 'active'
              check (status in ('active', 'done', 'cancelled', 'abandoned', 'expired')),
  step        text not null default 'name',
  answers     jsonb not null default '{}'::jsonb,
  retries     int not null default 0,
  call_id     bigint references public.lead_calls (id) on delete set null,
  started_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists call_booking_one_active on public.call_booking_sessions (phone10)
  where status = 'active';
create index if not exists call_booking_phone_idx on public.call_booking_sessions (phone10, started_at desc);

alter table public.call_booking_sessions enable row level security;
revoke all on public.call_booking_sessions from anon, authenticated;
grant all on public.call_booking_sessions to service_role;
grant select, insert, update on public.call_booking_sessions to leadgen_api;

-- What the person told the bot (name, topic, program, day, time) on the call itself
alter table public.lead_calls add column if not exists booking jsonb;
