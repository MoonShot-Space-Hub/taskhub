-- =============================================================================
-- MK TaskHub · 8700 · MV Stats: event leads, "On leave", and the HOD's daily approval
-- Owner, 2026-12-12, from Sagar's own event call report ("Calling stats for ABCT Dec
-- 2026"): an event template (its name is the event's name) has a number of leads
-- allotted to each caller; a caller can be "On leave" for a day; and a day's numbers
-- reach Management only once the team's HOD (Sagar / Rahul) has checked — and if
-- needed corrected — them, then approved.
--   * stats_lead_allotments: leads given to each caller, per template. Total leads for
--     the event = their sum. Set by the team's HOD (never deleted: set to 0 instead).
--   * stats_leaves: a caller marked "On leave" for a day, per team, by the HOD. Undone
--     by setting removed_at, never deleted.
--   * stats_day_approvals: one row per template + day once the HOD approves it.
--     "Reopen" sets reopened_at (the day leaves Management's view again until it is
--     approved again); never deleted.
--   * stats_review_log: append-only — every approve / reopen / leave / leads change,
--     who did it and when.
--   * stats_template_versions.lead_fields: which of the template's own fields count
--     "calls made" (for Pending = leads − calls made) and "converted" (for Conversion
--     = converted ÷ leads). {} = the app's defaults ("calls_done", "paid").
-- Reads follow the template's own rule (can_see_stats_template_for); every write goes
-- through the server (service role), like every other stats table.
-- =============================================================================

alter table public.stats_template_versions
  add column lead_fields jsonb not null default '{}' check (jsonb_typeof(lead_fields) = 'object');

create table public.stats_lead_allotments (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.stats_templates (id),
  employee_id uuid not null references public.employees (id),
  leads integer not null check (leads between 0 and 1000000),
  updated_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (template_id, employee_id)
);

create table public.stats_leaves (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  employee_id uuid not null references public.employees (id),
  leave_date date not null,
  marked_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Set when the HOD takes the leave back ("Not on leave"); cleared if marked again.
  removed_at timestamptz,
  unique (team_id, employee_id, leave_date)
);
create index stats_leaves_team_idx on public.stats_leaves (team_id, leave_date);

create table public.stats_day_approvals (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.stats_templates (id),
  reporting_date date not null,
  approved_by uuid not null references public.employees (id),
  approved_at timestamptz not null default now(),
  -- Set by "Reopen" (the day goes back to the HOD for changes); cleared on approval.
  reopened_at timestamptz,
  reopened_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (template_id, reporting_date)
);

create table public.stats_review_log (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id),
  template_id uuid references public.stats_templates (id),
  -- The caller it was about (leave, leads), or null for a whole day (approve, reopen).
  employee_id uuid references public.employees (id),
  reporting_date date,
  action text not null check (action in ('approved', 'reopened', 'on_leave', 'leave_removed', 'leads_set')),
  detail text,
  actor_id uuid not null references public.employees (id),
  created_at timestamptz not null default now()
);
create index stats_review_log_team_idx on public.stats_review_log (team_id, id);

create trigger stats_lead_allotments_touch before update on public.stats_lead_allotments
  for each row execute function public.touch_updated_at();
create trigger stats_leaves_touch before update on public.stats_leaves
  for each row execute function public.touch_updated_at();
create trigger stats_day_approvals_touch before update on public.stats_day_approvals
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.stats_lead_allotments');
select public.protect_from_delete('public.stats_leaves');
select public.protect_from_delete('public.stats_day_approvals');
select public.protect_append_only('public.stats_review_log');

alter table public.stats_lead_allotments enable row level security;
alter table public.stats_leaves enable row level security;
alter table public.stats_day_approvals enable row level security;
alter table public.stats_review_log enable row level security;

create policy "See leads of my teams' stats templates" on public.stats_lead_allotments
  for select to authenticated
  using (exists (
    select 1 from public.stats_templates t
     where t.id = template_id
       and public.can_see_stats_template_for(public.current_employee_id(), t.team_id)
  ));

create policy "See leave in my teams' stats" on public.stats_leaves
  for select to authenticated
  using (public.can_see_stats_template_for(public.current_employee_id(), team_id));

create policy "See approvals of my teams' stats" on public.stats_day_approvals
  for select to authenticated
  using (exists (
    select 1 from public.stats_templates t
     where t.id = template_id
       and public.can_see_stats_template_for(public.current_employee_id(), t.team_id)
  ));

create policy "See the stats review log as HOD / company view" on public.stats_review_log
  for select to authenticated
  using (public.can_see_team_stats_for(public.current_employee_id(), team_id));

revoke insert, update, delete, truncate, references, trigger
  on public.stats_lead_allotments, public.stats_leaves, public.stats_day_approvals,
     public.stats_review_log
  from authenticated;
revoke all
  on public.stats_lead_allotments, public.stats_leaves, public.stats_day_approvals,
     public.stats_review_log
  from anon;
grant select
  on public.stats_lead_allotments, public.stats_leaves, public.stats_day_approvals,
     public.stats_review_log
  to authenticated;
