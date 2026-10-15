-- =============================================================================
-- MK TaskHub · 0700 · Sign-in without the server's secret key
-- Sign-in used the service-role key to (1) check the team list before sending an
-- email link and (2) link the Supabase user to the employee. If that key was
-- missing or wrong, everybody was told "not on the team list". These two small
-- functions let sign-in work with the public key only, and reveal nothing except
-- a yes/no answer for one email address.
-- =============================================================================

-- Is this email an active, visible employee? (Used before sending a sign-in link.)
create or replace function public.is_active_employee_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.email = lower(trim(p_email)) and e.active
  )
$$;

revoke execute on function public.is_active_employee_email(text) from public;
grant execute on function public.is_active_employee_email(text) to anon, authenticated;

-- Links the signed-in Supabase user to the employee with the same email, if not
-- linked yet. Returns the employee id, or null if they are not on the team list.
create or replace function public.link_me_to_employee()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_id uuid;
begin
  if v_uid is null or v_email = '' then
    return null;
  end if;

  select e.id into v_id from public.employees e where e.auth_user_id = v_uid and e.active;
  if v_id is not null then
    update public.employees set last_seen_at = now() where id = v_id;
    return v_id;
  end if;

  update public.employees e
     set auth_user_id = v_uid, last_seen_at = now()
   where e.email = v_email and e.active and e.auth_user_id is null
  returning e.id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.link_me_to_employee() from public, anon;
grant execute on function public.link_me_to_employee() to authenticated;
