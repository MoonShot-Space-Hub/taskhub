-- =============================================================================
-- MK TaskHub · 0900 · Messages list
-- One call returns the signed-in person's chats with the last message and how many
-- messages they have not read yet. Only their own chats (they must be a member).
-- =============================================================================

create or replace function public.my_conversations()
returns table (
  id uuid,
  kind public.conversation_kind,
  title text,
  team_id uuid,
  other_employee_id uuid,     -- for direct messages: the other person
  member_count integer,
  last_message_at timestamptz,
  last_body text,
  last_sender_id uuid,
  unread integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select public.current_employee_id() as id)
  select
    c.id,
    c.kind,
    c.title,
    c.team_id,
    (select m2.employee_id from public.conversation_members m2
      where c.kind = 'dm' and m2.conversation_id = c.id and m2.employee_id <> me.id
      limit 1),
    (select count(*)::int from public.conversation_members m3
      where m3.conversation_id = c.id and m3.left_at is null),
    c.last_message_at,
    last.body,
    last.sender_id,
    (select count(*)::int from public.messages x
      where x.conversation_id = c.id
        and (mm.last_read_at is null or x.created_at > mm.last_read_at)
        and x.sender_id is distinct from me.id)
  from me
  join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null
  join public.conversations c on c.id = mm.conversation_id
  left join lateral (
    select x.body, x.sender_id from public.messages x
    where x.conversation_id = c.id
    order by x.created_at desc
    limit 1
  ) last on true
  order by
    case c.kind when 'announcement' then 0 when 'team' then 1 else 2 end,
    c.last_message_at desc nulls last,
    c.title
$$;

revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;

-- Total unread messages, for the badge on the Messages button.
create or replace function public.my_unread_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(unread), 0)::int from public.my_conversations()
$$;

revoke execute on function public.my_unread_count() from public, anon;
grant execute on function public.my_unread_count() to authenticated;

-- Who answers an "ask another team" request: the team's first HOD, else the manager.
create or replace function public.team_contact_for(p_team uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select tl.employee_id from public.team_leads tl
       join public.employees e on e.id = tl.employee_id and e.active
      where tl.team_id = p_team and tl.removed_at is null
      order by tl.created_at limit 1),
    (select m.id from public.employees m
      where m.access_level = 'MANAGER' and m.active
      order by m.created_at limit 1)
  )
$$;

revoke execute on function public.team_contact_for(uuid) from public, anon;
grant execute on function public.team_contact_for(uuid) to authenticated;
