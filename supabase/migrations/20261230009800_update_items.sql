-- =============================================================================
-- MV Connect · 9800 · Updates: sales videos, government data and marketing stats
-- Owner, 2026-12-30 (Sales and Trading feedback): "only economic calendar is better,
-- then can add sales video links, data stats of govt and marketing can add".
--
-- * One new table; nothing existing is changed.
-- * Added by HODs and the Super Admin only (owner's choice), through the server.
-- * `team_ids`: who sees it. Empty = everyone. Otherwise people in or leading one of
--   those teams, whoever added it, and the Super Admin.
-- * Nothing is deleted (golden rule 3): "Remove" sets archived_at.
-- =============================================================================

create table public.update_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('video', 'data', 'marketing')),
  title text not null check (char_length(title) between 1 and 200),
  value text check (char_length(value) between 1 and 40),
  note text check (char_length(note) <= 500),
  source text check (char_length(source) <= 120),
  url text check (url ~ '^https?://' and char_length(url) <= 2000),
  team_ids uuid[] not null default '{}',
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references public.employees (id),
  -- A video needs its link; a number needs the number and where it comes from.
  check (kind <> 'video' or url is not null),
  check (kind = 'video' or (value is not null and source is not null))
);
create index update_items_kind_idx on public.update_items (kind, created_at desc)
  where archived_at is null;

select public.protect_from_delete('public.update_items');

alter table public.update_items enable row level security;

create policy "Read updates for my teams" on public.update_items
  for select to authenticated
  using (
    archived_at is null
    and public.current_employee_id() is not null
    and (
      team_ids = '{}'
      or created_by = public.current_employee_id()
      or public.can_read_research_news(team_ids) -- Super Admin, or in/leading a team
    )
  );

revoke all on public.update_items from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.update_items from authenticated;
grant select on public.update_items to authenticated;
