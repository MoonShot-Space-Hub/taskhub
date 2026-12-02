-- =============================================================================
-- MK TaskHub · 7100 · Polls in chat
-- A quick vote inside a chat, like WhatsApp's poll (owner, 2026-12-02 feature
-- survey, selected alongside multi-select, link previews and per-person seen-by —
-- the last of which turned out to already exist, via Message info). A poll is its
-- own message (messages.kind = 'poll', body = the question) so it shows in the
-- timeline, search and "Load earlier" exactly like any other message; its options
-- never change once posted (protect_append_only, same as a sent message). A vote
-- can be taken back, never deleted — same removed_at pattern as message_reactions
-- / message_stars (migrations 1000 / 1800).
-- =============================================================================

alter table public.messages drop constraint messages_kind_check;
alter table public.messages
  add constraint messages_kind_check check (kind in ('text', 'system', 'ai', 'poll'));

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null unique references public.messages (id),
  conversation_id uuid not null references public.conversations (id),
  multiple boolean not null default false,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now()
);
select public.protect_append_only('public.polls');

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id),
  text text not null check (char_length(text) between 1 and 120),
  position smallint not null
);
create index poll_options_poll_idx on public.poll_options (poll_id);
select public.protect_append_only('public.poll_options');

create table public.poll_votes (
  poll_id uuid not null references public.polls (id),
  option_id uuid not null references public.poll_options (id),
  employee_id uuid not null references public.employees (id),
  voted_at timestamptz not null default now(),
  removed_at timestamptz, -- taken back, never deleted
  primary key (poll_id, option_id, employee_id)
);
create index poll_votes_poll_idx on public.poll_votes (poll_id);
select public.protect_from_delete('public.poll_votes');

-- ---------------------------------------------------------------------------
-- Row Level Security: read-only for members of the poll's own chat.
-- ---------------------------------------------------------------------------

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

create policy "See polls in my chats" on public.polls
  for select to authenticated
  using (public.is_conversation_member_for(public.current_employee_id(), conversation_id));

create policy "See options of polls in my chats" on public.poll_options
  for select to authenticated
  using (exists (
    select 1 from public.polls p
     where p.id = poll_id
       and public.is_conversation_member_for(public.current_employee_id(), p.conversation_id)
  ));

create policy "See votes on polls in my chats" on public.poll_votes
  for select to authenticated
  using (exists (
    select 1 from public.polls p
     where p.id = poll_votes.poll_id
       and public.is_conversation_member_for(public.current_employee_id(), p.conversation_id)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.polls, public.poll_options, public.poll_votes from authenticated;
revoke all on public.polls, public.poll_options, public.poll_votes from anon;
grant select on public.polls, public.poll_options, public.poll_votes to authenticated;

-- Live vote counts in an open chat, the same way reactions update live.
alter publication supabase_realtime add table public.poll_votes;
