-- Team page manages logins directly (no invite emails, no service-role key):
--   * Add      -> creates a confirmed login with NO password; the person sets their own password
--                 with "Forgot password?" on the dashboard login page.
--   * Remove   -> blocks the login (banned) as well as the dashboard role; "Give access back" unblocks.
-- Only the API's leadgen_api role may call these; nobody ever sees or sets a password here.

create or replace function public.team_ensure_login(p_email text, p_name text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_id    uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'not an email address';
  end if;
  if not exists (select 1 from public.team_members where email = v_email) then
    raise exception 'add the person to the team list first';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    update auth.users set banned_until = null where lower(email) = v_email and banned_until is not null;
    return 'exists';
  end if;

  v_id := gen_random_uuid();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change,
                          email_change_token_current, reauthentication_token, phone_change, phone_change_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, '', now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          case when p_name is null then '{}'::jsonb else jsonb_build_object('name', p_name) end,
          now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
          now(), now());
  return 'created';
end;
$$;

create or replace function public.team_set_login_blocked(p_email text, p_blocked boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found boolean;
begin
  if not exists (select 1 from public.team_members where email = lower(trim(p_email))) then
    return false;                      -- only people on the team list, never anyone else
  end if;
  update auth.users set banned_until = case when p_blocked then 'infinity'::timestamptz end, updated_at = now()
   where lower(email) = lower(trim(p_email));
  v_found := found;
  if p_blocked then                    -- sign them out everywhere
    delete from auth.sessions s using auth.users u where s.user_id = u.id and lower(u.email) = lower(trim(p_email));
  end if;
  return v_found;
end;
$$;

create or replace function public.team_logins()
returns table (email text, has_login boolean, blocked boolean, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.email, u.id is not null, coalesce(u.banned_until > now(), false), u.last_sign_in_at
    from public.team_members t
    left join auth.users u on lower(u.email) = t.email;
$$;

revoke all on function public.team_ensure_login(text, text) from public, anon, authenticated;
revoke all on function public.team_set_login_blocked(text, boolean) from public, anon, authenticated;
revoke all on function public.team_logins() from public, anon, authenticated;
grant execute on function public.team_ensure_login(text, text) to leadgen_api;
grant execute on function public.team_set_login_blocked(text, boolean) to leadgen_api;
grant execute on function public.team_logins() to leadgen_api;
