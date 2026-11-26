-- =============================================================================
-- MK TaskHub · 6100 · Notes: nested folders
-- Owner (2026-11-26 audit, item 7): "I should be able to create one specific folder,
-- and in that folder I would be able to store all the things, like the way we store
-- in our computer desktop" — a folder is just a note row with is_folder = true;
-- parent_id points at the folder it lives in (null = the top level).
-- =============================================================================

alter table public.notes
  add column parent_id uuid references public.notes (id),
  add column is_folder boolean not null default false;

-- A note can't be its own folder. (Moving a folder into one of its own descendants
-- is a rarer mistake, checked by the server before the update — see moveNote().)
alter table public.notes
  add constraint notes_parent_not_self check (parent_id is distinct from id);

create index notes_parent_idx on public.notes (owner_id, parent_id);

-- Table-level "grant select ... to authenticated" from migration 1900 already covers
-- every column (no per-column grants on notes, unlike employees / tool_accounts), so
-- these two new columns need no extra grant.
