-- =============================================================================
-- MV Connect · 5000 · Version 2.20: Trainings are documents, not meetings
-- Owner (2026-11-23): "In training there will not be any kind of meeting. All training
-- will be PDF / docs: the steps to follow and the problem we are solving. It is handled
-- by the AI Automation team."
--   * trainings: title, the problem it solves, the steps, optional link and PDF, for
--     everyone (team_id null) or one department. Archived, never deleted.
--   * Read: like SOPs (own departments + company-wide; leaders read all).
--   * Write: the AI Automation team (app setting "tools_team") and the Super Admin —
--     checked on the server (canEditTraining); signed-in sessions can only read.
--   * Old training sessions (meetings.kind = 'training') stay in the database untouched.
-- =============================================================================

create table public.trainings (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),          -- null = everyone
  title text not null check (char_length(title) between 1 and 200),
  problem text not null default '' check (char_length(problem) <= 5000),
  body text not null default '' check (char_length(body) <= 20000),
  link text not null default '' check (link = '' or link ~* '^https?://'),
  pdf_path text check (pdf_path is null or pdf_path like 'trainings/%'),
  pdf_name text,
  version integer not null default 1,
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  updated_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trainings_team_idx on public.trainings (team_id) where archived_at is null;

create trigger trainings_touch before update on public.trainings
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.trainings');

alter table public.trainings enable row level security;
-- Same reading rule as SOPs: company-wide for all, a department's for its people, all
-- for leaders.
create policy "Read trainings" on public.trainings
  for select to authenticated
  using (public.can_read_sop_for(public.current_employee_id(), team_id));
revoke insert, update, delete, truncate, references, trigger on public.trainings from authenticated;
revoke all on public.trainings from anon;
grant select on public.trainings to authenticated;
