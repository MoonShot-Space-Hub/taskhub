-- =============================================================================
-- MV Connect · 4600 · Version 2.13: channels (owner, 2026-11-13)
-- Channels are group chats with a fixed company name (Broadcast, Webinar, …). Everyone
-- in a channel can post; the Super Admin (and channel admins) pick who is in it.
-- They are ordinary groups (kind = 'group') marked is_channel, so every group rule,
-- alert and "Super Admin in every group" already applies. Nothing is deleted.
-- =============================================================================

alter table public.conversations
  add column is_channel boolean not null default false;

-- The owner's list. Each one starts with the Super Admins (trigger from 4300).
insert into public.conversations (kind, title, description, is_channel)
select 'group', name, 'Channel', true
  from unnest(array[
    'Broadcast', 'Webinar', 'Stats', 'Calling Data & Stats', 'ADS', 'Sales', 'Content Team',
    'YouTube Channel', 'Customer Support (Internal)', 'Automation & AI', 'Support',
    'Social Media', 'Bukkansview', 'Digital', 'Zoom Team', 'Pages', 'Studio', 'Next Event',
    'Creative Team', 'DLA Unofficial', 'HODs', 'AV Team', 'Trading'
  ]) with ordinality as l(name, n)
 where not exists (
   select 1 from public.conversations c where c.is_channel and c.title = l.name)
 order by n;
