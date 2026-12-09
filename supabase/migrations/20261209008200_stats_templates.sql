-- =============================================================================
-- MK TaskHub · 8200 · MV Stats, part 1: reporting templates
-- A per-team, HOD-configurable reporting template (which fields a daily stats report
-- has, which are required, campaign options, how each field rolls up, which metrics
-- show on Home vs. in the chat summary card, reporting frequency and submission
-- deadline) — the foundation for Submit Stats (Messages), My Stats (Employee Home)
-- and Team Stats (HOD Home), built in later PRs on top of this.
--   * stats_templates: one row per team, pointing at its current version.
--   * stats_template_versions: append-only — every save is a new version, so a past
--     submission always stays interpretable against the template version active when
--     it was made. Nothing is ever overwritten.
--   * Read: a team's members and HOD, and everyone with the company view (same reach
--     as a team tracker). Write: only through the server (HOD / Manager / Admins).
-- =============================================================================

create table public.stats_templates (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams (id),
  current_version integer not null default 1,
  created_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stats_template_versions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.stats_templates (id),
  version integer not null check (version > 0),
  -- [{ "key":"calls_done", "label":"Calls Done", "type":"number|duration|money|text|choice",
  --    "required":true, "options":[], "aggregation":"sum|avg|min|max|last",
  --    "showOnHome":true, "showOnChatSummary":true }]
  fields jsonb not null check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) between 1 and 40),
  -- ["Diwali campaign", "New year offer"] — empty means this team reports without one.
  campaigns jsonb not null default '[]' check (jsonb_typeof(campaigns) = 'array'),
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  deadline_time text check (deadline_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  unique (template_id, version)
);
create index stats_template_versions_template_idx
  on public.stats_template_versions (template_id, version desc);

create trigger stats_templates_touch before update on public.stats_templates
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.stats_templates');
select public.protect_append_only('public.stats_template_versions');

-- Who reads a team's reporting template: its members and HOD, and everyone with the
-- company view. Mirrors can_use_tracker_for exactly.
create or replace function public.can_see_stats_template_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees e where e.id = p_employee and e.active)
     and (public.has_company_view_for(p_employee)
          or p_team = any (public.employee_team_ids(p_employee))
          or p_team = any (public.lead_team_ids(p_employee)))
$$;
revoke execute on function public.can_see_stats_template_for(uuid, uuid) from public, anon;
grant execute on function public.can_see_stats_template_for(uuid, uuid) to authenticated;

alter table public.stats_templates enable row level security;
alter table public.stats_template_versions enable row level security;

create policy "See my teams' stats templates" on public.stats_templates
  for select to authenticated
  using (public.can_see_stats_template_for(public.current_employee_id(), team_id));

create policy "See versions of my teams' stats templates" on public.stats_template_versions
  for select to authenticated
  using (exists (
    select 1 from public.stats_templates t
     where t.id = template_id
       and public.can_see_stats_template_for(public.current_employee_id(), t.team_id)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.stats_templates, public.stats_template_versions from authenticated;
revoke all on public.stats_templates, public.stats_template_versions from anon;
grant select on public.stats_templates, public.stats_template_versions to authenticated;
