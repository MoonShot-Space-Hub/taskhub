-- =============================================================================
-- MV Connect · 9400 · Personal profile photo ("DP"), like WhatsApp
-- Owner, 2026-12-15: "add an option to add dp like whatsapp, we can already add on
-- groups, let us add on personal level too, can edit the dp too".
--
-- * `employees.photo_path`: where the person's own photo is stored (R2 / chat-files
--   path under `profiles/<employee id>/`), null = no photo (the usual icon shows).
-- * `employees.photo_updated_at`: changes with every new photo, so a cached old
--   picture is never shown after a change.
-- * Everyone signed in sees everyone's photo (colleagues, like WhatsApp contacts);
--   only the person themself sets or removes it, through the server
--   (src/server/profile-photo.ts, service client). Removing only clears the
--   column — the stored file is kept (golden rule 3).
-- * Both columns are granted to `authenticated` (rule from migration 4000).
-- =============================================================================

alter table public.employees
  add column photo_path text check (photo_path is null or photo_path ~ '^profiles/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'),
  add column photo_updated_at timestamptz;

grant select (photo_path, photo_updated_at) on public.employees to authenticated;
