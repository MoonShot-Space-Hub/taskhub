-- =============================================================================
-- MK TaskHub · 4000 · Private columns + one pending "need more time" per task (audit 2026-10-30)
--   * employees.notes (HR notes) could be read by every signed-in person with their own
--     session. Now only the server reads it (Admin → People, after canManagePeople).
--   * tool_accounts plan / price / renewal / credits / notes could be read by everyone who
--     sees the account. Now only the server reads them (keepers and company leaders).
--   * Two "need more time" requests on the same task at once both went in; then the
--     "already asked" check broke. One pending request per task is now enforced.
-- Column grants: signed-in people keep SELECT on every OTHER column. A column added to
-- these two tables later must be granted to `authenticated` in its own migration.
-- =============================================================================

-- --- employees: everything except notes ----------------------------------------
revoke select on public.employees from authenticated, anon;
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'employees' and column_name <> 'notes';
  execute format('grant select (%s) on public.employees to authenticated', v_cols);
end $$;

-- --- tool_accounts: everything except the money and notes columns -----------------
revoke select on public.tool_accounts from authenticated, anon;
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'tool_accounts'
     and column_name not in ('notes', 'plan', 'price_amount', 'price_period',
                             'renewal_date', 'credits');
  execute format('grant select (%s) on public.tool_accounts to authenticated', v_cols);
end $$;

-- --- approvals: one pending more-time request per task ----------------------------
-- Old duplicates are never deleted (golden rule 3). If any exist, the index is skipped
-- with a notice; the server check still stops new ones.
do $$
begin
  if exists (
    select 1 from public.approvals
     where kind = 'more_time' and status = 'pending'
     group by task_id having count(*) > 1
  ) then
    raise notice 'approvals: duplicate pending more-time requests exist; unique index skipped';
  else
    create unique index if not exists approvals_one_pending_more_time
      on public.approvals (task_id)
      where kind = 'more_time' and status = 'pending';
  end if;
end $$;
