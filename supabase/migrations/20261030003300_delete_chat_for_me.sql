-- =============================================================================
-- MK TaskHub · 3300 · "Delete chat" for an archived chat (owner, 2026-10-30)
-- Like WhatsApp: the chat leaves my list and its messages so far are hidden for me.
-- Nothing is deleted: conversation_members.cleared_at only marks where my copy starts.
-- A new message brings the chat back, showing only what came after.
-- =============================================================================

alter table public.conversation_members
  add column cleared_at timestamptz;       -- "Delete chat": I see only messages after this

comment on column public.conversation_members.cleared_at is
  'Set by "Delete chat" (for me only). Messages before it are hidden for this member.';

-- Chat list: leave out chats I deleted that have nothing new; the last message shown is
-- one after the delete. Same columns as 1800.
create or replace function public.my_conversations()
returns table (
  id uuid,
  kind public.conversation_kind,
  title text,
  team_id uuid,
  other_employee_id uuid,
  member_count integer,
  last_message_at timestamptz,
  last_body text,
  last_sender_id uuid,
  last_file_mime text,
  unread integer,
  pinned boolean,
  others_read_at timestamptz,
  muted boolean,
  archived boolean,
  photo_file_id uuid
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
    coalesce((select e.body from public.message_edits e where e.message_id = last.id
              order by e.id desc limit 1), last.body),
    last.sender_id,
    (select f.mime from public.files f where f.id = last.file_id),
    (select count(*)::int from public.messages x
      where x.conversation_id = c.id
        and (mm.last_read_at is null or x.created_at > mm.last_read_at)
        and (mm.cleared_at is null or x.created_at > mm.cleared_at)
        and x.sender_id is distinct from me.id),
    mm.pinned_at is not null,
    (select case when bool_or(o.last_read_at is null) then null else min(o.last_read_at) end
       from public.conversation_members o
      where o.conversation_id = c.id and o.employee_id <> me.id and o.left_at is null),
    mm.muted_until is not null and mm.muted_until > now(),
    mm.archived_at is not null,
    c.photo_file_id
  from me
  join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null
  join public.conversations c on c.id = mm.conversation_id
  left join lateral (
    select x.id, x.body, x.sender_id, x.file_id from public.messages x
    where x.conversation_id = c.id
      and (mm.cleared_at is null or x.created_at > mm.cleared_at)
      and not exists (select 1 from public.message_hidden h
                       where h.message_id = x.id and h.employee_id = me.id)
    order by x.created_at desc
    limit 1
  ) last on true
  where mm.cleared_at is null or coalesce(c.last_message_at, c.created_at) > mm.cleared_at
  order by
    mm.pinned_at desc nulls last,
    coalesce(c.last_message_at, c.created_at) desc,
    c.title
$$;

-- Search my chats: not in messages I deleted.
create or replace function public.search_my_messages(p_query text)
returns table (id uuid, conversation_id uuid, body text, sender_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select public.current_employee_id() as id)
  select x.id, x.conversation_id,
         coalesce((select e.body from public.message_edits e where e.message_id = x.id
                   order by e.id desc limit 1), x.body),
         x.sender_id, x.created_at
  from me
  join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null
  join public.messages x on x.conversation_id = mm.conversation_id
  where char_length(trim(p_query)) >= 2
    and x.kind <> 'system'
    and (mm.cleared_at is null or x.created_at > mm.cleared_at)
    and not exists (select 1 from public.message_hidden h where h.message_id = x.id and h.employee_id = me.id)
    and (x.body ilike '%' || replace(replace(trim(p_query), '%', '\%'), '_', '\_') || '%'
         or exists (select 1 from public.message_edits e
                     where e.message_id = x.id
                       and e.body ilike '%' || replace(replace(trim(p_query), '%', '\%'), '_', '\_') || '%'))
  order by x.created_at desc
  limit 50
$$;
