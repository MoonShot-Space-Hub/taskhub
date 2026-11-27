-- =============================================================================
-- MK TaskHub · 6400 · An optional title next to a person's name
-- Owner (2026-11-27): "in front of vishal sir and meghana mention co founder" —
-- a short, optional title (e.g. "Co-founder") shown next to a person's name in
-- the Me screen's People directory, in place of the generic access level badge
-- for owners. Set per person in Admin -> People; nobody is pre-filled here, since
-- that is real people's own data, not something a migration should guess
-- (data/private is git-ignored and never committed).
-- This project's own rule: a new column on employees must be granted to
-- authenticated in its own migration (it isn't part of the blanket table grant —
-- employees uses an explicit per-column grant since migration 4000, excluding
-- notes).
-- =============================================================================

alter table public.employees add column title text not null default '';
grant select (title) on public.employees to authenticated;
