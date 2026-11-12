-- =============================================================================
-- MV Connect · 4200 · Version 2.6: who may use AI + AI reports (owner, 2026-11-12)
-- "Super Admin and Admin only for AI use, others ask the Super Admin" and
-- "let people create their report from AI after permission from the Super Admin".
--   * ai_access: one row per request / grant. kind 'ai' = Task Assistant + fill a task
--     from one sentence; kind 'reports' = AI reports. The Super Admin and the Admins
--     (FOUNDER) have both without a row; everyone else needs an approved row, which only
--     the Super Admin gives or takes back (checked by the server).
--   * reports.kind gains 'ai_report' (a report a person asked the AI to write).
--   * Nothing is deleted: access is declined or taken back, never removed.
-- =============================================================================

create table public.ai_access (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  kind text not null check (kind in ('ai', 'reports')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'revoked')),
  reason text not null default '' check (char_length(reason) <= 500),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.employees (id),
  decided_at timestamptz,
  decision_note text not null default '' check (char_length(decision_note) <= 500),
  updated_at timestamptz not null default now()
);
create index ai_access_employee_idx on public.ai_access (employee_id, kind, status);
-- One open request and one live grant per person per kind.
create unique index ai_access_one_pending on public.ai_access (employee_id, kind)
  where status = 'pending';
create unique index ai_access_one_approved on public.ai_access (employee_id, kind)
  where status = 'approved';

create trigger ai_access_touch before update on public.ai_access
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.ai_access');

alter table public.ai_access enable row level security;

-- People see their own requests; the Super Admin sees everyone's.
create policy "See my AI access, Super Admin sees all" on public.ai_access
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.employee_level(public.current_employee_id()) = 'SUPER_ADMIN'
  );

revoke insert, update, delete, truncate, references, trigger on public.ai_access from authenticated;
revoke all on public.ai_access from anon;
grant select on public.ai_access to authenticated;

-- AI reports live in the existing reports table (employee_id = who asked for it).
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('daily_briefing', 'monday_report', 'weekly_insights', 'early_warning', 'ai_report'));

-- On by default, like every AI feature; an admin can switch it off.
insert into public.ai_settings (feature, enabled, provider, description)
values ('ai_report', true, 'anthropic', 'AI reports (after the Super Admin allows it)')
on conflict (feature) do nothing;
