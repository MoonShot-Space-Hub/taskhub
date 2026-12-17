-- =============================================================================
-- MV Connect · 9600 · "Delete for everyone" really deletes the text (owner, 2026-12-15:
-- "it shouldn't be seen to super admin either, delete for all will be deleted for all
-- that's it").
--   * No copy of the text or its edits is saved any more: nobody can read it after,
--     the Super Admin included.
--   * The attached file (photo / PDF / voice note) still stays in storage (owner's choice).
--   * The 8 copies saved between 13 Nov and today stay in message_deletions (owner's
--     choice); the table is simply not written to any more.
-- Same name and result as before, so the app is unchanged.
-- =============================================================================

create or replace function public.delete_my_message(p_message uuid, p_actor uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
    from public.messages
   where id = p_message and sender_id = p_actor and kind = 'text' and deleted_at is null;
  if not found then
    raise exception 'Not your message' using errcode = 'P0001';
  end if;

  -- Everyone sees "This message was deleted". The text, every edit, reactions, stars
  -- and translations go; the file row and the stored file stay.
  perform set_config('taskhub.purge', 'on', true);
  delete from public.message_edits where message_id = p_message;
  delete from public.message_reactions where message_id = p_message;
  delete from public.message_stars where message_id = p_message;
  delete from public.message_translations where message_id = p_message;
  update public.messages
     set body = '', file_id = null, mentions = '{}', forwarded = false, deleted_at = now()
   where id = p_message;
  return;
end;
$$;

revoke execute on function public.delete_my_message(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_my_message(uuid, uuid) to service_role;
