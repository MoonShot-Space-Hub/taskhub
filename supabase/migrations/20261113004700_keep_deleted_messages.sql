-- =============================================================================
-- MV Connect · 4700 · Version 2.14: "Delete for everyone" keeps the message (owner,
-- 2026-11-13: "like WhatsApp it shows 'This message was deleted', and the message must
-- never get deleted").
--   * Chats still show "This message was deleted" for everyone.
--   * Before the message is blanked, everything it was is copied into
--     message_deletions: the text, every edit, the file, @mentions, the reply and who
--     deleted it when. That table can never lose or change a row, and only the Super
--     Admin can read it.
--   * The file (photo / PDF / voice note) is no longer removed from storage.
-- =============================================================================

create table public.message_deletions (
  id bigint generated always as identity primary key,
  message_id uuid not null unique references public.messages (id),
  conversation_id uuid not null references public.conversations (id),
  sender_id uuid references public.employees (id),
  body text not null default '',                 -- the text as first sent
  edits jsonb not null default '[]',             -- every edit: [{body, at}]
  file_id uuid references public.files (id),
  reply_to uuid,
  mentions uuid[] not null default '{}',
  forwarded boolean not null default false,
  sent_at timestamptz not null,
  deleted_by uuid not null references public.employees (id),
  deleted_at timestamptz not null default now()
);
create index message_deletions_conversation_idx on public.message_deletions (conversation_id, deleted_at desc);
select public.protect_append_only('public.message_deletions');

alter table public.message_deletions enable row level security;
create policy "Super Admin reads deleted messages" on public.message_deletions
  for select to authenticated
  using (public.employee_level(public.current_employee_id()) = 'SUPER_ADMIN');
revoke insert, update, delete, truncate, references, trigger on public.message_deletions from authenticated;
revoke all on public.message_deletions from anon;
grant select on public.message_deletions to authenticated;

-- Same name and result as before (the app is unchanged); it now keeps a copy and no
-- longer removes the file. Returns no storage paths, so nothing is deleted in storage.
create or replace function public.delete_my_message(p_message uuid, p_actor uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg public.messages%rowtype;
begin
  select * into v_msg
    from public.messages
   where id = p_message and sender_id = p_actor and kind = 'text' and deleted_at is null;
  if not found then
    raise exception 'Not your message' using errcode = 'P0001';
  end if;

  -- 1. Keep everything the message was.
  insert into public.message_deletions
    (message_id, conversation_id, sender_id, body, edits, file_id, reply_to, mentions,
     forwarded, sent_at, deleted_by)
  values (
    v_msg.id, v_msg.conversation_id, v_msg.sender_id, v_msg.body,
    coalesce((select jsonb_agg(jsonb_build_object('body', e.body, 'at', e.created_at) order by e.id)
                from public.message_edits e where e.message_id = v_msg.id), '[]'),
    v_msg.file_id, v_msg.reply_to, coalesce(v_msg.mentions, '{}'), v_msg.forwarded,
    v_msg.created_at, p_actor);

  -- 2. Everyone now sees "This message was deleted". The edits are kept above; reactions,
  --    stars and translations of a deleted message are dropped (as on WhatsApp).
  perform set_config('taskhub.purge', 'on', true);
  delete from public.message_edits where message_id = p_message;
  delete from public.message_reactions where message_id = p_message;
  delete from public.message_stars where message_id = p_message;
  delete from public.message_translations where message_id = p_message;
  update public.messages
     set body = '', file_id = null, mentions = '{}', forwarded = false, deleted_at = now()
   where id = p_message;
  -- The file row and the stored file stay (nothing to remove).
  return;
end;
$$;

revoke execute on function public.delete_my_message(uuid, uuid) from public, anon, authenticated;
