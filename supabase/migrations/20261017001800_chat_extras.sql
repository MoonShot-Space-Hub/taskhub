-- =============================================================================
-- MK TaskHub · 1800 · More WhatsApp: forward, star, search, group photo, mute,
-- archive, message info, edit, hide for me
-- Owner (2026-10-17). Nothing is deleted:
--   * an edit adds a row to message_edits (the original stays; "edited" shows),
--   * "Hide for me" only hides the message for that person (message_hidden),
--   * un-starring / un-archiving set a date back to null.
-- =============================================================================

alter table public.messages add column forwarded boolean not null default false;
alter table public.conversations add column photo_file_id uuid references public.files (id);
alter table public.conversation_members
  add column muted_until timestamptz,      -- no phone alerts until then
  add column archived_at timestamptz;      -- moved to "Archived" in my list

create table public.message_stars (
  message_id uuid not null references public.messages (id),
  employee_id uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (message_id, employee_id)
);
create index message_stars_employee_idx on public.message_stars (employee_id) where removed_at is null;
select public.protect_from_delete('public.message_stars');

create table public.message_edits (
  id bigint generated always as identity primary key,
  message_id uuid not null references public.messages (id),
  body text not null check (char_length(body) between 1 and 10000),
  edited_by uuid not null references public.employees (id),
  created_at timestamptz not null default now()
);
create index message_edits_message_idx on public.message_edits (message_id, id desc);
select public.protect_append_only('public.message_edits');

create table public.message_hidden (
  message_id uuid not null references public.messages (id),
  employee_id uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  primary key (message_id, employee_id)
);
select public.protect_append_only('public.message_hidden');

alter table public.message_stars enable row level security;
alter table public.message_edits enable row level security;
alter table public.message_hidden enable row level security;

create policy "My stars" on public.message_stars
  for select to authenticated using (employee_id = public.current_employee_id());
create policy "My hidden messages" on public.message_hidden
  for select to authenticated using (employee_id = public.current_employee_id());
create policy "Edits in my chats" on public.message_edits
  for select to authenticated
  using (exists (select 1 from public.messages m
                  where m.id = message_id
                    and public.is_conversation_member_for(public.current_employee_id(), m.conversation_id)));

revoke insert, update, delete, truncate, references, trigger
  on public.message_stars, public.message_edits, public.message_hidden from authenticated;
revoke all on public.message_stars, public.message_edits, public.message_hidden from anon;
grant select on public.message_stars, public.message_edits, public.message_hidden to authenticated;

alter publication supabase_realtime add table public.message_edits;

-- Chat list: also mute / archive / group photo, and the latest wording of edited messages.
drop function if exists public.my_unread_count();
drop function if exists public.my_conversations();

create function public.my_conversations()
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
      and not exists (select 1 from public.message_hidden h
                       where h.message_id = x.id and h.employee_id = me.id)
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

-- Badge on the Messages button: muted and archived chats do not count.
create function public.my_unread_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(unread), 0)::int from public.my_conversations() where not muted and not archived
$$;

revoke execute on function public.my_unread_count() from public, anon;
grant execute on function public.my_unread_count() to authenticated;

-- Search my chats (text and edits), newest first.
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
    and not exists (select 1 from public.message_hidden h where h.message_id = x.id and h.employee_id = me.id)
    and (x.body ilike '%' || replace(replace(trim(p_query), '%', '\%'), '_', '\_') || '%'
         or exists (select 1 from public.message_edits e
                     where e.message_id = x.id
                       and e.body ilike '%' || replace(replace(trim(p_query), '%', '\%'), '_', '\_') || '%'))
  order by x.created_at desc
  limit 50
$$;

revoke execute on function public.search_my_messages(text) from public, anon;
grant execute on function public.search_my_messages(text) to authenticated;
