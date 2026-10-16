-- =============================================================================
-- MK TaskHub · 1300 · Chat like WhatsApp
-- Owner's request (2026-10-16): WhatsApp look with ✓✓ read ticks, photos / PDFs /
-- voice notes, online / last seen / typing, and a chat list with search and pins.
--   * conversation_members.pinned_at: pinned chats stay on top (per person).
--   * conversation_members joins the realtime feed so ✓✓ turns blue live.
--   * my_conversations() also returns the pin, what the last message carried and
--     when everyone else last read the chat.
--   * Private storage bucket "chat-files" (15 MB, photos / PDF / audio). Nobody reads
--     it directly: the server checks the person may see the file, then hands out a
--     short-lived link. Files are archived, never deleted.
-- =============================================================================

alter table public.conversation_members add column pinned_at timestamptz;

alter publication supabase_realtime add table public.conversation_members;

-- The return type changes, so the function is replaced (my_unread_count is rebuilt too).
drop function if exists public.my_unread_count();
drop function if exists public.my_conversations();

create function public.my_conversations()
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
  last_file_mime text,        -- photo / PDF / voice note in the last message
  unread integer,
  pinned boolean,
  others_read_at timestamptz  -- everyone else has read up to here (✓✓ blue)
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
    (select f.mime from public.files f where f.id = last.file_id),
    (select count(*)::int from public.messages x
      where x.conversation_id = c.id
        and (mm.last_read_at is null or x.created_at > mm.last_read_at)
        and x.sender_id is distinct from me.id),
    mm.pinned_at is not null,
    (select case when bool_or(o.last_read_at is null) then null else min(o.last_read_at) end
       from public.conversation_members o
      where o.conversation_id = c.id and o.employee_id <> me.id and o.left_at is null)
  from me
  join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null
  join public.conversations c on c.id = mm.conversation_id
  left join lateral (
    select x.body, x.sender_id, x.file_id from public.messages x
    where x.conversation_id = c.id
    order by x.created_at desc
    limit 1
  ) last on true
  order by
    mm.pinned_at desc nulls last,
    coalesce(c.last_message_at, c.created_at) desc,
    c.title
$$;

revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;

create function public.my_unread_count()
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

-- Private bucket for chat attachments. No storage policies: only the server (service
-- role) uploads via signed upload links and reads via short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-files',
  'chat-files',
  false,
  15728640,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
    'application/pdf',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav'
  ]
)
on conflict (id) do nothing;
