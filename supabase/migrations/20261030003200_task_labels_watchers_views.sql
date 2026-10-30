-- =============================================================================
-- MK TaskHub · 3200 · Version 1.2 part 2: labels, watchers, saved views, file history
-- Owner approved (2026-10-30, "go ahead"). Nothing is ever deleted: a label taken off
-- a task, a watcher who stops watching and a saved view that is removed all get
-- removed_at; labels themselves are archived.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Labels: one company-wide list (e.g. "Reel", "Urgent client"), made by leaders.
-- ---------------------------------------------------------------------------

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default 'gray'
    check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple')),
  created_by uuid references public.employees (id),
  archived_at timestamptz,               -- hidden from pickers, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live label per name (case does not matter).
create unique index labels_name_idx on public.labels (lower(btrim(name))) where archived_at is null;
comment on table public.labels is 'Labels are archived, never deleted.';

create trigger labels_touch before update on public.labels
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.labels');

-- A label on a task. Taking it off sets removed_at; putting it back adds a new row.
create table public.task_labels (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  label_id uuid not null references public.labels (id),
  added_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.employees (id)
);
create unique index task_labels_live_idx on public.task_labels (task_id, label_id)
  where removed_at is null;
create index task_labels_label_idx on public.task_labels (label_id) where removed_at is null;
select public.protect_from_delete('public.task_labels');

-- ---------------------------------------------------------------------------
-- Watchers: people who get the same alerts as the task's owner and giver.
-- ---------------------------------------------------------------------------

create table public.task_watchers (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  employee_id uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz                 -- stopped watching, never deleted
);
create unique index task_watchers_live_idx on public.task_watchers (task_id, employee_id)
  where removed_at is null;
create index task_watchers_employee_idx on public.task_watchers (employee_id)
  where removed_at is null;
select public.protect_from_delete('public.task_watchers');

-- ---------------------------------------------------------------------------
-- Saved views: a person's own one-tap filters on the Tasks page (private).
-- `query` is the Tasks address after "?", checked by the server.
-- ---------------------------------------------------------------------------

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  query text not null check (char_length(query) <= 500),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index saved_views_employee_idx on public.saved_views (employee_id) where removed_at is null;
select public.protect_from_delete('public.saved_views');

-- ---------------------------------------------------------------------------
-- History (golden rule 5): labels on/off and files added/removed land in task_history.
-- ---------------------------------------------------------------------------

create or replace function public.task_labels_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_name text;
  v_field text;
begin
  if tg_op = 'INSERT' then
    v_field := 'label_added';
  elsif new.removed_at is not null and old.removed_at is null then
    v_field := 'label_removed';
  else
    return new;
  end if;
  select name into v_name from public.labels where id = new.label_id;
  insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
  values (new.task_id, v_actor, case when v_actor is null then 'Manual' else '' end,
          v_field, null, v_name);
  return new;
end;
$$;

create trigger task_labels_history after insert or update on public.task_labels
  for each row execute function public.task_labels_after_write();

create or replace function public.task_files_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id(), new.added_by);
begin
  insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
  values (new.task_id, v_actor, '', 'file_added', null,
          (select name from public.files where id = new.file_id));
  return new;
end;
$$;

create trigger task_files_history after insert on public.task_files
  for each row execute function public.task_files_after_insert();

create or replace function public.files_after_archive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
begin
  if new.task_id is not null and new.archived_at is not null and old.archived_at is null then
    insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value)
    values (new.task_id, v_actor, case when v_actor is null then 'Manual' else '' end,
            'file_removed', null, new.name);
  end if;
  return new;
end;
$$;

create trigger files_archive_history after update of archived_at on public.files
  for each row execute function public.files_after_archive();

-- Files added before this migration: write their "added a file" line once.
insert into public.task_history (task_id, actor_id, actor_label, field, old_value, new_value, created_at)
select tf.task_id, tf.added_by, '', 'file_added', null, f.name, tf.created_at
  from public.task_files tf
  join public.files f on f.id = tf.file_id
 where not exists (
   select 1 from public.task_history h
    where h.task_id = tf.task_id and h.field = 'file_added' and h.new_value = f.name
 );

-- ---------------------------------------------------------------------------
-- Row Level Security: read-only for signed-in people, writes go through the server.
-- ---------------------------------------------------------------------------

alter table public.labels enable row level security;
alter table public.task_labels enable row level security;
alter table public.task_watchers enable row level security;
alter table public.saved_views enable row level security;

create policy "Everyone sees labels" on public.labels
  for select to authenticated using (public.current_employee_id() is not null);

create policy "See labels of allowed tasks" on public.task_labels
  for select to authenticated using (public.can_see_task(task_id));

create policy "See watchers of allowed tasks" on public.task_watchers
  for select to authenticated using (public.can_see_task(task_id));

create policy "Own saved views only" on public.saved_views
  for select to authenticated using (employee_id = public.current_employee_id());

revoke insert, update, delete, truncate, references, trigger
  on public.labels, public.task_labels, public.task_watchers, public.saved_views
  from authenticated;
revoke all on public.labels, public.task_labels, public.task_watchers, public.saved_views
  from anon;
grant select on public.labels, public.task_labels, public.task_watchers, public.saved_views
  to authenticated;

revoke execute on function public.task_labels_after_write() from public, anon, authenticated;
revoke execute on function public.task_files_after_insert() from public, anon, authenticated;
revoke execute on function public.files_after_archive() from public, anon, authenticated;
