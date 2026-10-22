-- =============================================================================
-- MK TaskHub · 3100 · Chat delete like WhatsApp
-- Owner (2026-10-22): in chats, people delete only THEIR OWN messages ("Delete for
-- everyone"); other people's messages can only be removed from my own view ("Delete
-- for me" = message_hidden, already there). A deleted message stays in its place as
-- "This message was deleted": its text, edits, translations, reactions, stars and
-- file are removed. Only the server (service role) calls this, after checking that
-- the person is the sender.
-- =============================================================================

alter table public.messages add column deleted_at timestamptz;

-- A deleted message has no text and no file.
alter table public.messages drop constraint messages_check;
alter table public.messages
  add constraint messages_body_or_file
  check (char_length(body) > 0 or file_id is not null or deleted_at is not null);

create or replace function public.delete_my_message(p_message uuid, p_actor uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file uuid;
  v_path text;
begin
  select file_id into v_file
    from public.messages
   where id = p_message and sender_id = p_actor and kind = 'text' and deleted_at is null;
  if not found then
    raise exception 'Not your message' using errcode = 'P0001';
  end if;

  perform set_config('taskhub.purge', 'on', true);
  delete from public.message_edits where message_id = p_message;
  delete from public.message_reactions where message_id = p_message;
  delete from public.message_stars where message_id = p_message;
  delete from public.message_translations where message_id = p_message;
  update public.messages
     set body = '', file_id = null, mentions = '{}', forwarded = false, deleted_at = now()
   where id = p_message;

  -- Its file goes too, unless something else still uses it.
  if v_file is not null
     and not exists (select 1 from public.messages where file_id = v_file)
     and not exists (select 1 from public.conversations where photo_file_id = v_file)
     and not exists (select 1 from public.task_files where file_id = v_file)
     and not exists (select 1 from public.documents where file_id = v_file) then
    select storage_path into v_path from public.files where id = v_file;
    delete from public.files where id = v_file;
    if v_path is not null
       and not exists (select 1 from public.files where storage_path = v_path)
       and not exists (select 1 from public.note_files where storage_path = v_path) then
      return next v_path;
    end if;
  end if;
end;
$$;

revoke execute on function public.delete_my_message(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_my_message(uuid, uuid) to service_role;
