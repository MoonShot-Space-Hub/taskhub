-- =============================================================================
-- MK TaskHub · 3900 · Project "way of working" and SOP (owner, 2026-10-30)
-- The Goal → Plan → Select tool → Execute → Verify → Deliver flow moves from SOPs to
-- Projects, and a project can follow an existing SOP. Both are optional.
--   * projects.sop_id: the SOP this project follows (or null).
--   * projects.flow:   the filled steps as JSON {"goal": "...", "plan": "...", ...}.
-- Reading follows the projects rules already in place; writing stays on the server.
-- =============================================================================

alter table public.projects
  add column sop_id uuid references public.sops (id),
  add column flow jsonb not null default '{}'
    check (jsonb_typeof(flow) = 'object' and octet_length(flow::text) <= 20000);

comment on column public.projects.flow is
  'Optional way of working: goal, plan, tool, execute, verify, deliver (text each).';
