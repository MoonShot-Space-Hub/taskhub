-- =============================================================================
-- MK TaskHub · 2000 · Link buttons in My Notes
-- Owner (2026-10-19): in Notes, save links (Google Sheets, Drive, …) as buttons with
-- a name and an optional description; tap the button to open the link.
--   * PRIVATE like notes: only the person sees their links.
--   * Nothing is deleted: a removed link is archived.
-- =============================================================================

create table public.note_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.employees (id),
  url text not null check (url ~* '^https?://' and char_length(url) <= 2000),
  label text not null check (char_length(label) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index note_links_owner_idx on public.note_links (owner_id, created_at) where archived_at is null;

create trigger note_links_touch before update on public.note_links
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.note_links');

alter table public.note_links enable row level security;
create policy "Only my links" on public.note_links
  for select to authenticated using (owner_id = public.current_employee_id());

revoke insert, update, delete, truncate, references, trigger on public.note_links from authenticated;
revoke all on public.note_links from anon;
grant select on public.note_links to authenticated;
