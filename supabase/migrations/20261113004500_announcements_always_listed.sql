-- =============================================================================
-- MV Connect · 4500 · Version 2.12: "All staff – announcements" always in the chat list
-- A member who had used "Delete chat" (cleared_at) or Archive on the announcements chat
-- no longer saw it at all — and with no new message it never came back. The app no
-- longer offers Archive / Delete chat for it; this brings it back for anyone it was
-- hidden from. Nothing is deleted.
-- =============================================================================

update public.conversation_members m
   set cleared_at = null, archived_at = null
  from public.conversations c
 where c.id = m.conversation_id and c.kind = 'announcement'
   and (m.cleared_at is not null or m.archived_at is not null);
