-- =============================================================================
-- MK TaskHub · 0400 · Messaging and files
-- conversations, conversation_members, messages (append-only), message_translations,
-- files (Google Drive or Supabase Storage), task_files, plus automatic team groups
-- and the "All staff – announcements" channel kept in sync with employees.
-- =============================================================================

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null,
  title text not null default '',
  team_id uuid references public.teams (id),        -- kind = team
  dm_key text unique,                                -- kind = dm: "<smaller id>:<larger id>"
  owner_employee_id uuid references public.employees (id), -- kind = assistant: whose assistant chat
  created_by uuid references public.employees (id),
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'dm' or dm_key is not null),
  check (kind <> 'team' or team_id is not null),
  check (kind <> 'assistant' or owner_employee_id is not null)
);
create unique index conversations_team_key on public.conversations (team_id) where kind = 'team';
create unique index conversations_announcement_key on public.conversations (kind) where kind = 'announcement';
create unique index conversations_assistant_key on public.conversations (owner_employee_id) where kind = 'assistant';

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id),
  employee_id uuid not null references public.employees (id),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  left_at timestamptz,                               -- leaving keeps the row
  primary key (conversation_id, employee_id)
);
create index conversation_members_employee_idx on public.conversation_members (employee_id)
  where left_at is null;

create table public.files (
  id uuid primary key default gen_random_uuid(),
  provider public.file_provider not null,
  drive_file_id text,
  drive_folder_id text,
  storage_path text,
  name text not null,
  mime text not null,
  size bigint not null check (size >= 0),
  uploaded_by uuid not null references public.employees (id),
  team_id uuid references public.teams (id),
  visibility public.visibility not null default 'team',
  task_id uuid references public.tasks (id),
  conversation_id uuid references public.conversations (id),
  archived_at timestamptz,                           -- archive instead of delete
  ai_summary text,
  ai_extracted jsonb,
  ai_processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (provider <> 'google_drive' or drive_file_id is not null),
  check (provider <> 'supabase' or storage_path is not null),
  check (visibility <> 'task' or task_id is not null),
  check (visibility <> 'conversation' or conversation_id is not null),
  check (visibility <> 'team' or team_id is not null)
);
create index files_task_idx on public.files (task_id);
create index files_conversation_idx on public.files (conversation_id);

create table public.task_files (
  task_id uuid not null references public.tasks (id),
  file_id uuid not null references public.files (id),
  added_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  primary key (task_id, file_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id),
  sender_id uuid references public.employees (id),   -- null for AI / system messages
  body text not null default '' check (char_length(body) <= 10000),
  kind text not null default 'text' check (kind in ('text', 'system', 'ai')),
  file_id uuid references public.files (id),
  reply_to uuid references public.messages (id),
  ai_generated boolean not null default false,
  created_at timestamptz not null default now(),
  check (char_length(body) > 0 or file_id is not null)
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);

create table public.message_translations (
  message_id uuid not null references public.messages (id),
  language text not null check (language in ('en', 'mr', 'hi')),
  body text not null,
  provider public.ai_provider,
  model text,
  created_at timestamptz not null default now(),
  primary key (message_id, language)
);

create trigger conversations_touch before update on public.conversations
  for each row execute function public.touch_updated_at();
create trigger files_touch before update on public.files
  for each row execute function public.touch_updated_at();

select public.protect_from_delete('public.conversations');
select public.protect_from_delete('public.conversation_members');
select public.protect_from_delete('public.files');
select public.protect_from_delete('public.task_files');
select public.protect_append_only('public.messages');
select public.protect_append_only('public.message_translations');

-- Keep conversations.last_message_at current for sorting and unread counts.
create or replace function public.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_bump_conversation after insert on public.messages
  for each row execute function public.messages_after_insert();

-- ---------------------------------------------------------------------------
-- Automatic team groups and announcements
-- ---------------------------------------------------------------------------

-- Adds the member (or re-opens a membership they left).
create or replace function public.join_conversation(p_conversation uuid, p_employee uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.conversation_members (conversation_id, employee_id)
  values (p_conversation, p_employee)
  on conflict (conversation_id, employee_id) do update set left_at = null
  where public.conversation_members.left_at is not null
$$;

-- Makes sure every visible team has its group and the announcements channel exists.
create or replace function public.ensure_team_conversations()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (kind, title, team_id)
  select 'team', t.name, t.id
  from public.teams t
  where not t.is_hidden
    and not exists (select 1 from public.conversations c where c.kind = 'team' and c.team_id = t.id);

  update public.conversations c set title = t.name
  from public.teams t
  where c.kind = 'team' and c.team_id = t.id and c.title <> t.name;

  insert into public.conversations (kind, title)
  select 'announcement', 'All staff – announcements'
  where not exists (select 1 from public.conversations where kind = 'announcement');
end;
$$;

-- Brings one employee's team-group and announcement memberships in line with
-- their teams and active flag. Never deletes: leaving sets left_at.
create or replace function public.sync_employee_conversations(p_employee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees%rowtype;
  v_teams uuid[];
  v_conv record;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    return;
  end if;

  perform public.ensure_team_conversations();
  v_teams := case when v_emp.active and not v_emp.is_hidden
                  then public.employee_team_ids(p_employee) else '{}' end;

  for v_conv in
    select c.id, c.kind, c.team_id from public.conversations c where c.kind in ('team', 'announcement')
  loop
    if (v_conv.kind = 'team' and v_conv.team_id = any (v_teams))
       or (v_conv.kind = 'announcement' and v_emp.active and not v_emp.is_hidden) then
      perform public.join_conversation(v_conv.id, p_employee);
    else
      update public.conversation_members
         set left_at = now()
       where conversation_id = v_conv.id and employee_id = p_employee and left_at is null;
    end if;
  end loop;
end;
$$;

create or replace function public.on_employee_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_employee_conversations(new.id);
  return new;
end;
$$;

create trigger employees_sync_conversations
  after insert or update of main_team_id, active, is_hidden on public.employees
  for each row execute function public.on_employee_changed();

create or replace function public.on_employee_team_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_employee_conversations(new.employee_id);
  return new;
end;
$$;

create trigger employee_teams_sync_conversations
  after insert or update on public.employee_teams
  for each row execute function public.on_employee_team_changed();

create or replace function public.on_team_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.ensure_team_conversations();
  return new;
end;
$$;

create trigger teams_sync_conversations
  after insert or update of name, is_hidden on public.teams
  for each row execute function public.on_team_changed();

select public.ensure_team_conversations();

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_conversation_member_for(p_employee uuid, p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    join public.employees e on e.id = m.employee_id and e.active
    where m.conversation_id = p_conversation and m.employee_id = p_employee and m.left_at is null
  )
$$;

-- Only ADMIN / MANAGER / FOUNDER post in the announcements channel.
create or replace function public.can_post_in_for(p_employee uuid, p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_conversation_member_for(p_employee, p_conversation)
     and (
       (select c.kind from public.conversations c where c.id = p_conversation) <> 'announcement'
       or public.employee_level(p_employee) in ('FOUNDER', 'MANAGER', 'ADMIN', 'SYSTEM')
     )
$$;

create or replace function public.can_see_file_for(p_employee uuid, p_file uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_file public.files%rowtype;
begin
  if not exists (select 1 from public.employees where id = p_employee and active) then
    return false;
  end if;
  select * into v_file from public.files where id = p_file;
  if not found then
    return false;
  end if;
  if v_file.uploaded_by = p_employee or public.has_company_view_for(p_employee) then
    return true;
  end if;

  return case v_file.visibility
    when 'company' then true
    when 'team' then v_file.team_id = any (public.employee_team_ids(p_employee))
    when 'task' then public.can_see_task_for(p_employee, v_file.task_id)
    when 'conversation' then public.is_conversation_member_for(p_employee, v_file.conversation_id)
    else false -- 'leaders' handled by company view above
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security (read-only for signed-in users)
-- ---------------------------------------------------------------------------

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_translations enable row level security;
alter table public.files enable row level security;
alter table public.task_files enable row level security;

create policy "See own conversations" on public.conversations
  for select to authenticated
  using (public.is_conversation_member_for(public.current_employee_id(), id));

create policy "See members of own conversations" on public.conversation_members
  for select to authenticated
  using (public.is_conversation_member_for(public.current_employee_id(), conversation_id));

create policy "Read messages in own conversations" on public.messages
  for select to authenticated
  using (public.is_conversation_member_for(public.current_employee_id(), conversation_id));

create policy "Read translations in own conversations" on public.message_translations
  for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_id
      and public.is_conversation_member_for(public.current_employee_id(), m.conversation_id)));

create policy "See allowed files" on public.files
  for select to authenticated
  using (public.can_see_file_for(public.current_employee_id(), id));

create policy "See files of allowed tasks" on public.task_files
  for select to authenticated using (public.can_see_task(task_id));

-- Real time for chat.
alter publication supabase_realtime add table public.messages;
