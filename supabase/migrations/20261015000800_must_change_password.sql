-- =============================================================================
-- MK TaskHub · 0800 · "Change your password" on first sign-in
-- Admins give people a starting password (e.g. the same default for everyone).
-- must_change_password = true sends the person to "Choose your own password" as
-- soon as they sign in; they cannot use the app until they have done so.
-- =============================================================================

alter table public.employees
  add column must_change_password boolean not null default false;

comment on column public.employees.must_change_password is
  'True after an admin sets a password; cleared when the person picks their own.';

-- Called by the app right after the signed-in person has changed their own password.
create or replace function public.password_changed_by_me()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.employees
     set must_change_password = false
   where id = public.current_employee_id()
$$;

revoke execute on function public.password_changed_by_me() from public, anon;
grant execute on function public.password_changed_by_me() to authenticated;
