-- =============================================================================
-- MK TaskHub · 3800 · Version 2.0: simple automations (owner, 2026-10-30)
-- "When a task in <team> becomes <status>, tell <who>" and
-- "When an item in <tracker> moves to <column>, tell <who>".
--   * automations: the rules. team_id null = every team (tasks only). Made by the team's
--     HOD, the Manager, the Admins and the Super Admin (checked by the server).
--   * automation_runs: every time a rule fired (append-only), so leaders see it works.
--   * Nothing is deleted: rules are switched off or archived.
-- =============================================================================

create table public.automations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  team_id uuid references public.teams (id),            -- null = every team
  trigger_kind text not null check (trigger_kind in ('task_status', 'tracker_stage')),
  tracker_id uuid references public.trackers (id),       -- for tracker_stage
  status text not null check (char_length(status) between 1 and 40), -- task status or tracker column key
  target_kind text not null
    check (target_kind in ('person', 'team_hods', 'managers', 'owner', 'giver')),
  target_person uuid references public.employees (id),
  enabled boolean not null default true,
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (trigger_kind <> 'tracker_stage' or tracker_id is not null),
  check (target_kind <> 'person' or target_person is not null)
);
create index automations_live_idx on public.automations (trigger_kind, status)
  where enabled and archived_at is null;

create table public.automation_runs (
  id bigint generated always as identity primary key,
  automation_id uuid not null references public.automations (id),
  subject_id uuid not null,                               -- the task or tracker item
  notified integer not null default 0,                    -- how many people were told
  created_at timestamptz not null default now()
);
create index automation_runs_rule_idx on public.automation_runs (automation_id, created_at desc);

create trigger automations_touch before update on public.automations
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.automations');
select public.protect_append_only('public.automation_runs');

alter table public.automations enable row level security;
alter table public.automation_runs enable row level security;

-- Everyone sees the rules of their own teams (and company-wide ones); leaders see all.
create policy "See automations of my teams" on public.automations
  for select to authenticated
  using (
    public.current_employee_id() is not null
    and (team_id is null
         or public.has_company_view_for(public.current_employee_id())
         or team_id = any (public.employee_team_ids(public.current_employee_id()))
         or team_id = any (public.lead_team_ids(public.current_employee_id())))
  );

create policy "See runs of automations I can see" on public.automation_runs
  for select to authenticated
  using (exists (select 1 from public.automations a where a.id = automation_id));

revoke insert, update, delete, truncate, references, trigger
  on public.automations, public.automation_runs from authenticated;
revoke all on public.automations, public.automation_runs from anon;
grant select on public.automations, public.automation_runs to authenticated;
