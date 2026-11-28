-- =============================================================================
-- MK TaskHub · 6900 · SOPs and Trainings: boxes grouped into sections
-- Owner (2026-11-28): "there should be like another box, title, subtitle,
-- description... if I want to add a double title... I should have that option.
-- This will be of one section." A section is now a group of boxes (heading + text,
-- a Training's box keeping its picture), not a single box — `sops.sections` and
-- `trainings.steps` go from a flat list of boxes to a list of groups, each itself a
-- list of boxes. Existing content (if any) is wrapped as one group holding exactly
-- what it had before, so nothing already written is lost. No check constraint
-- enforces this shape (just array-of-array vs array), so this is a data-only
-- migration — safe to run even against empty tables.
-- =============================================================================

update public.sops
   set sections = jsonb_build_array(sections)
 where jsonb_typeof(sections) = 'array'
   and jsonb_array_length(sections) > 0
   and jsonb_typeof(sections -> 0) <> 'array';

update public.trainings
   set steps = jsonb_build_array(steps)
 where jsonb_typeof(steps) = 'array'
   and jsonb_array_length(steps) > 0
   and jsonb_typeof(steps -> 0) <> 'array';
