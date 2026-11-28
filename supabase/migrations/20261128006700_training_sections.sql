-- =============================================================================
-- MK TaskHub · 6700 · Trainings: free headed cards, not a fixed template
-- Owner (2026-11-28): "don't keep a fixed rigid structure... let the structure be
-- defined by the AI automation team... because many times the structure change for
-- the SOP as well as for the training things." A step card gains a free `heading`
-- (the AI & Automation team's own label, not a fixed one); the old problem/needs/
-- mistakes/done_when single-text columns, and the even older one-text `body`, fold
-- into the step list itself as its first/last cards, in the same order they showed
-- on screen, so nothing already written is lost. Those old columns are kept,
-- untouched, for history — the app no longer reads or writes them.
-- =============================================================================

update public.trainings t
   set steps =
     (case when coalesce(t.problem, '') <> '' then
        jsonb_build_array(jsonb_build_object('heading', 'Problem', 'text', t.problem, 'image', null))
      else '[]'::jsonb end)
     || (case when coalesce(t.needs, '') <> '' then
        jsonb_build_array(jsonb_build_object('heading', 'What you need', 'text', t.needs, 'image', null))
      else '[]'::jsonb end)
     || (case
           when jsonb_array_length(coalesce(t.steps, '[]'::jsonb)) > 0 then
             (select coalesce(jsonb_agg(
                jsonb_build_object(
                  'heading', coalesce(elem->>'heading', ''),
                  'text', elem->>'text',
                  'image', elem->'image'
                ) order by ord
              ), '[]'::jsonb)
              from jsonb_array_elements(t.steps) with ordinality as e(elem, ord))
           when coalesce(t.body, '') <> '' then
             jsonb_build_array(jsonb_build_object('heading', '', 'text', t.body, 'image', null))
           else '[]'::jsonb
         end)
     || (case when coalesce(t.mistakes, '') <> '' then
        jsonb_build_array(jsonb_build_object('heading', 'Common mistakes', 'text', t.mistakes, 'image', null))
      else '[]'::jsonb end)
     || (case when coalesce(t.done_when, '') <> '' then
        jsonb_build_array(jsonb_build_object('heading', 'Done when', 'text', t.done_when, 'image', null))
      else '[]'::jsonb end)
 where coalesce(t.problem, '') <> '' or coalesce(t.needs, '') <> '' or coalesce(t.mistakes, '') <> ''
    or coalesce(t.done_when, '') <> '' or coalesce(t.body, '') <> ''
    or jsonb_array_length(coalesce(t.steps, '[]'::jsonb)) > 0;
