-- =============================================================================
-- MK TaskHub · 7000 · Link previews in chat
-- A small title / description / image card under a pasted link, like WhatsApp
-- (owner, 2026-12-02 feature survey). This table is only a server-side fetch
-- cache (one row per link, refreshed after a week) — never read through RLS, so
-- it gets no select policy; the server always reads and writes it with the
-- service-role client (src/server/link-preview.ts). Not business data, so it is
-- fine to overwrite / let it go stale, unlike the rest of the app's "nothing is
-- ever deleted" rule.
-- =============================================================================

create table public.link_previews (
  url text primary key,
  title text,
  description text,
  image_url text,
  site_name text,
  fetched_at timestamptz not null default now(),
  failed boolean not null default false
);

alter table public.link_previews enable row level security;
