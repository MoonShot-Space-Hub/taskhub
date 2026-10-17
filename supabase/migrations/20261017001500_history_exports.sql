-- =============================================================================
-- MK TaskHub · 1500 · Download log
-- Owner (2026-10-17): everyone can download their own data (Excel / PDF) for a
-- period. Every download is written here (who, what, which dates, format), so
-- company data leaving the app can be checked. Append-only, never deleted.
-- =============================================================================

create table public.data_exports (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  kinds text[] not null,                         -- tasks / routine / meetings / reminders
  scope text not null check (scope in ('mine', 'team', 'all')),
  period_from date not null,
  period_to date not null,
  format text not null check (format in ('xlsx', 'pdf')),
  created_at timestamptz not null default now()
);
create index data_exports_employee_idx on public.data_exports (employee_id, created_at desc);
select public.protect_append_only('public.data_exports');

alter table public.data_exports enable row level security;

-- Own downloads; leaders see all of them.
create policy "See downloads" on public.data_exports
  for select to authenticated
  using (employee_id = public.current_employee_id() or public.has_company_view());

revoke insert, update, delete, truncate, references, trigger on public.data_exports from authenticated;
revoke all on public.data_exports from anon;
grant select on public.data_exports to authenticated;
