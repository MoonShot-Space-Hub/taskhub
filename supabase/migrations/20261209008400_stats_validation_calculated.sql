-- =============================================================================
-- MK TaskHub · 8400 · MV Stats: template name, configurable validation + calculated
-- fields. Three new columns on stats_template_versions (additive, defaulted — every
-- existing version keeps working exactly as before):
--   * name: a reporting template's own name ("Daily Calling Stats"), shown as the
--     Submit Stats modal's subtitle and on every chat card — distinct from the team's
--     own name, since a team's template isn't always just called after the team.
--   * validation_rules: cross-field checks the HOD configures (e.g. "Connected cannot
--     exceed Calls Done"), enforced on both the submit form and the server. Found and
--     fixed a real gap: the Sales template previously accepted Connected > Calls Done.
--   * calculated_fields: HOD-configured percentage metrics (numerator ÷ denominator ×
--     100), generalizing the one built-in "Connection Rate" calculation to any pair of
--     fields — never a form input, always computed and shown read-only.
-- No existing data changes meaning: every template version saved before this
-- migration gets the same default name and empty rules/calculated fields, and behaves
-- exactly as it did (its own historical chat cards are untouched either way).
-- =============================================================================

alter table public.stats_template_versions
  add column name text not null default 'Daily Stats' check (char_length(name) between 1 and 60),
  add column validation_rules jsonb not null default '[]'
    check (jsonb_typeof(validation_rules) = 'array'),
  add column calculated_fields jsonb not null default '[]'
    check (jsonb_typeof(calculated_fields) = 'array');

-- The template's name, frozen at submit time onto its own chat card — same reasoning
-- as team_id already being carried along on this table: a true snapshot, not a live
-- join, so a card stays readable even if the HOD renames the template later. A card
-- posted before this existed has no name; the UI falls back to a plain default there.
alter table public.stats_submission_cards
  add column template_name text;
