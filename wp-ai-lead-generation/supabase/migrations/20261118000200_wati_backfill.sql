-- One-time / occasional "fetch past chats from WATI" runs (e.g. the 13-18 Nov 2026 gap when
-- n8n was down and the webhook did not exist yet). The API works through a run in small steps:
--   1. 'listing'  - page through WATI contacts, queue numbers active since the start date
--   2. 'fetching' - pull each queued number's messages into wati_messages
-- The every-minute sync then turns numbers that messaged us into leads.

create table if not exists public.wati_backfill_runs (
  id              bigint generated always as identity primary key,
  since           timestamptz not null,
  until           timestamptz not null,       -- stop where the live webhook took over (no duplicates)
  status          text not null default 'listing' check (status in ('listing', 'fetching', 'done', 'error', 'cancelled')),
  contact_page    int not null default 0,     -- last contacts page read
  contacts_seen   int not null default 0,
  numbers_found   int not null default 0,
  numbers_done    int not null default 0,
  messages_saved  int not null default 0,
  last_error      text,
  started_by      text not null,
  started_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.wati_backfill_numbers (
  run_id     bigint not null references public.wati_backfill_runs (id) on delete cascade,
  wa_digits  text not null check (wa_digits ~ '^\d{10,15}$'),
  name       text,
  done       boolean not null default false,
  messages   int not null default 0,
  primary key (run_id, wa_digits)
);

alter table public.wati_backfill_runs enable row level security;
alter table public.wati_backfill_numbers enable row level security;
revoke all on public.wati_backfill_runs, public.wati_backfill_numbers from anon, authenticated;
grant all on public.wati_backfill_runs, public.wati_backfill_numbers to service_role;
grant select, insert, update on public.wati_backfill_runs, public.wati_backfill_numbers to leadgen_api;
