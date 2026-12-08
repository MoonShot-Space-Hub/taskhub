-- =============================================================================
-- MV Connect · 8100 (2026-12-05) · Unread badge skips hidden/removed chats
--
-- Applied directly to production (not through a committed migration file) by a
-- parallel session working the same day. Confirmed against the live
-- `pg_get_functiondef()` output on 2026-12-08 and captured here verbatim so the
-- repo matches what's actually running.
--
-- `my_unread_count()` (20261017001800_chat_extras.sql) already skipped muted
-- and archived chats; this adds two more exclusions so the Messages badge
-- never counts a chat the person can't meaningfully act on:
--   - a conversation they were removed/left (`not c.removed` — the `removed`
--     column itself came from the Version 2.115 removed-from-group visibility
--     work, migration 7700);
--   - for a MANAGER specifically, the company announcement channel, which
--     Version 2.47 hid from their chat list entirely but whose unread count
--     was a known, accepted gap at the time ("isn't kind-aware... a known,
--     accepted gap, not a DB change for now") — this closes it.
-- =============================================================================

create or replace function public.my_unread_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(c.unread), 0)::int
    from public.my_conversations() c
   where not c.muted
     and not c.archived
     and not c.removed
     and not (c.kind = 'announcement' and exists (
       select 1 from public.employees e
        where e.id = public.current_employee_id() and e.access_level = 'MANAGER'))
$$;

revoke execute on function public.my_unread_count() from public, anon;
grant execute on function public.my_unread_count() to authenticated;
