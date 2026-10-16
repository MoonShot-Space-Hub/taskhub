-- =============================================================================
-- MK TaskHub · 1000 · Task steps, repeating tasks, chat replies / @mentions / 👍
-- Owner's request (2026-10-16): "Checklist in a task + repeating tasks" and
-- "@mention + reply + 👍 in chat". Nothing is ever deleted: a step that was added
-- by mistake is hidden with removed_at, a reaction taken back gets removed_at.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Task steps (a small checklist inside a task)
-- ---------------------------------------------------------------------------

create table public.task_steps (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  body text not null check (char_length(body) between 1 and 300),
  position integer not null default 0,
  done_at timestamptz,
  done_by uuid references public.employees (id),
  created_by uuid references public.employees (id),
  removed_at timestamptz,                -- hidden, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index task_steps_task_idx on public.task_steps (task_id, position);
comment on table public.task_steps is 'Steps are never deleted: removed_at hides one.';

create trigger task_steps_touch before update on public.task_steps
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.task_steps');

-- Step counts kept on the task, so lists can show "2/5" without extra reads.
alter table public.tasks
  add column steps_total smallint not null default 0,
  add column steps_done smallint not null default 0;

-- Repeating tasks: when one is marked Done, the server makes the next one.
alter table public.tasks
  add column repeat text not null default 'none'
    check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  add column repeated_from uuid references public.tasks (id);
create unique index tasks_repeated_from_idx on public.tasks (repeated_from)
  where repeated_from is not null;   -- one "next" task per finished one

-- Every step change lands in task_history (golden rule 5) and refreshes the counts.
create or replace function public.task_steps_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_label text := case when v_actor is null then 'Manual' else '' end;
  v_field text;
begin
  if tg_op = 'INSERT' then
    v_field := 'step_added';
  elsif new.removed_at is not null and old.removed_at is null then
    v_field := 'step_removed';
  elsif new.done_at is not null and old.done_at is null then
    v_field := 'step_done';
  elsif new.done_at is null and old.done_at is not null then
    v_field := 'step_undone';
  elsif new.body is distinct from old.body then
    v_field := 'step_renamed';
  end if;

  if v_field is not null then
    insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
    values (new.task_id, v_actor, v_label, v_field,
            case when tg_op = 'UPDATE' and v_field = 'step_renamed' then old.body end,
            new.body);
  end if;

  update public.tasks t
     set steps_total = s.total,
         steps_done = s.done,
         last_update_at = case when v_field in ('step_done', 'step_undone') then now()
                               else t.last_update_at end
    from (
      select count(*)::smallint as total,
             count(*) filter (where done_at is not null)::smallint as done
        from public.task_steps
       where task_id = new.task_id and removed_at is null
    ) s
   where t.id = new.task_id;
  return new;
end;
$$;

create trigger task_steps_history after insert or update on public.task_steps
  for each row execute function public.task_steps_after_write();

-- Record "repeat" changes in history too (same function as 0300, one more field).
create or replace function public.tasks_record_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_label text;
  v_field text;
  v_old jsonb;
  v_new jsonb;
begin
  -- No actor = a person edited the table directly (Supabase dashboard / SQL).
  v_label := case when v_actor is null then 'Manual' else '' end;

  if tg_op = 'INSERT' then
    insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
    values (new.id, coalesce(v_actor, new.created_by), v_label, 'created', null, new.title);
    return new;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach v_field in array array[
    'title', 'details', 'owner_id', 'team_id', 'due_date', 'priority', 'status', 'progress',
    'blocker', 'repeat'
  ] loop
    if v_old -> v_field is distinct from v_new -> v_field then
      insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
      values (new.id, v_actor, v_label, v_field, v_old ->> v_field, v_new ->> v_field);
    end if;
  end loop;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Chat: @mentions (people named in a message) and 👍 reactions.
-- messages.reply_to already exists (0400) for WhatsApp-style replies.
-- ---------------------------------------------------------------------------

alter table public.messages
  add column mentions uuid[] not null default '{}';

create table public.message_reactions (
  message_id uuid not null references public.messages (id),
  employee_id uuid not null references public.employees (id),
  emoji text not null check (emoji in ('👍', '✅', '🙏', '❤️', '😂')),
  created_at timestamptz not null default now(),
  removed_at timestamptz,                -- taken back, never deleted
  primary key (message_id, employee_id, emoji)
);
create index message_reactions_message_idx on public.message_reactions (message_id);
select public.protect_from_delete('public.message_reactions');

-- ---------------------------------------------------------------------------
-- Row Level Security: read-only for signed-in people, writes go through the server.
-- ---------------------------------------------------------------------------

alter table public.task_steps enable row level security;
alter table public.message_reactions enable row level security;

create policy "See steps of allowed tasks" on public.task_steps
  for select to authenticated using (public.can_see_task(task_id));

create policy "See reactions in own conversations" on public.message_reactions
  for select to authenticated
  using (exists (
    select 1 from public.messages m
     where m.id = message_id
       and public.is_conversation_member_for(public.current_employee_id(), m.conversation_id)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.task_steps, public.message_reactions from authenticated;
revoke all on public.task_steps, public.message_reactions from anon;
grant select on public.task_steps, public.message_reactions to authenticated;

-- Live 👍 in open chats.
alter publication supabase_realtime add table public.message_reactions;
