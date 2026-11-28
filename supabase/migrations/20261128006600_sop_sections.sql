-- =============================================================================
-- MK TaskHub · 6600 · SOPs: a free list of sections, not one fixed body
-- Owner (2026-11-28): "don't keep a fixed rigid structure... let the structure be
-- defined by the AI automation team... because many times the structure change for
-- the SOP as well as for the training things." An SOP's content becomes
-- `sections` — a small ordered JSON list of {heading, text}, the AI & Automation
-- team's own structure, same shape as a Training's step cards (minus the picture).
-- `body` (the old single free-text field) is kept, untouched, for history — the app
-- no longer reads or writes it. Existing SOPs' body text becomes one section.
-- =============================================================================

alter table public.sops
  add column sections jsonb not null default '[]'
    check (jsonb_typeof(sections) = 'array' and jsonb_array_length(sections) <= 50);

update public.sops
   set sections = jsonb_build_array(jsonb_build_object('heading', '', 'text', body))
 where coalesce(body, '') <> '';
