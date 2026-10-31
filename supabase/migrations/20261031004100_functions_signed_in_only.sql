-- =============================================================================
-- MK TaskHub · 4100 · Database functions only for signed-in people (audit 2026-10-30)
-- Supabase warned that about 35 helper functions (permission checks like
-- can_see_task_for, and is_active_employee_email) could be called by anyone on the
-- internet without signing in. Nobody needs them before sign-in: the app signs in with
-- email + password, and is_active_employee_email was only for the old email links.
--
-- For every app function in the public schema that `anon` can run:
--   * take EXECUTE away from PUBLIC and anon;
--   * give it back to `authenticated` and `service_role` only if they could run it
--     before (row rules call these helpers as the signed-in person; functions already
--     closed to signed-in people, like purge_* or tool_account_login_get, stay closed).
-- Functions that belong to extensions (pgvector …) are left alone.
-- New functions: add `revoke execute … from public, anon` in their own migration.
-- =============================================================================

do $$
declare
  f record;
  v_auth boolean;
  v_service boolean;
begin
  for f in
    select p.oid, p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                          and d.deptype = 'e')
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    v_auth := has_function_privilege('authenticated', f.oid, 'execute');
    v_service := has_function_privilege('service_role', f.oid, 'execute');
    execute format('revoke execute on function %s from public, anon', f.sig);
    if v_auth then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if v_service then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
