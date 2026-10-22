-- =============================================================================
-- MK TaskHub · 3000 · Work calendar (working Saturdays, holidays)
-- Owner (2026-10-22): Sunday is off; Saturday is usually off but some Saturdays are
-- working days; holidays are off. HR, Admin & Accounts, Admins and the Super Admin mark
-- days; everyone sees the calendar. Used for NOD (Projects), the morning list / evening
-- check-in, and the "Tomorrow" / "In a week" due-date chips.
--   Default: Mon–Fri working, Sat + Sun off. A row overrides one day:
--   'working' (e.g. a working Saturday), 'holiday' (e.g. Diwali) or 'normal' (back to default).
-- =============================================================================

create table public.work_calendar (
  day date primary key,
  kind text not null check (kind in ('working', 'holiday', 'normal')),
  note text not null default '' check (char_length(note) <= 120),
  set_by uuid references public.employees (id),
  updated_at timestamptz not null default now()
);

create trigger work_calendar_touch before update on public.work_calendar
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.work_calendar');

alter table public.work_calendar enable row level security;
create policy "Everyone sees the work calendar" on public.work_calendar
  for select to authenticated using (public.current_employee_id() is not null);
revoke insert, update, delete, truncate, references, trigger on public.work_calendar from authenticated;
revoke all on public.work_calendar from anon;
grant select on public.work_calendar to authenticated;
