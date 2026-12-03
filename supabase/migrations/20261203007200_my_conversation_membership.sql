-- =============================================================================
-- MV Connect · 7200 · PR-09 (AP-007): resolve "who is asking" via current_employee_id()
--   loadMessagesPage() (src/server/message-queries.ts) read the real signed-in auth
--   user directly (supabase.auth.getClaims()), instead of the impersonation-aware
--   identity every other query uses — so during Super Admin "Switch View" it showed
--   the Super Admin's own "Delete chat" state (and own identity for poll-vote
--   highlighting), not the person being viewed. This function lets that one hot-path
--   query ask the database for the acting employee's own conversation_members row in a
--   single round trip, the same way every other query in the app resolves identity,
--   without adding a second lookup to a function already optimized to two trips per
--   call (it runs every second for an open chat).
-- =============================================================================

create function public.my_conversation_membership(p_conversation_id uuid)
returns table (employee_id uuid, cleared_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select employee_id, cleared_at
    from public.conversation_members
   where conversation_id = p_conversation_id
     and employee_id = public.current_employee_id()
   limit 1
$$;

revoke execute on function public.my_conversation_membership(uuid) from public, anon;
grant execute on function public.my_conversation_membership(uuid) to authenticated;
