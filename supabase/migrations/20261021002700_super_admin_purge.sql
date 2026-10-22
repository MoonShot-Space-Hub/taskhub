-- =============================================================================
-- MK TaskHub · 2700 · "Delete forever" for the Super Admin
-- Owner (2026-10-21): the Super Admin may permanently delete, from the Archive:
-- archived tools / tool accounts (with their saved logins), archived projects / project
-- tasks, archived notes (with photos, PDFs, recordings) — and any chat message (with its
-- photo / voice / file) for everyone.
--
-- Everything else stays as before: DELETE is still refused on every protected table.
-- Only the purge_* functions below can delete; they switch on a flag for their own
-- transaction (taskhub.purge), refuse anything that is not archived, and can only be
-- called by the server (service role) after it has checked that the person is a
-- Super Admin. Sub tasks (real tasks) of a deleted project are kept as normal tasks.
-- =============================================================================

create or replace function public.forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('taskhub.purge', true) = 'on' then
    return old;
  end if;
  raise exception 'Deleting is not allowed in MK TaskHub (table %). Cancel, switch off or archive instead.',
    tg_table_name
    using errcode = 'P0001';
end;
$$;

create or replace function public.append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('taskhub.purge', true) = 'on' then
    return coalesce(new, old);
  end if;
  raise exception 'Table % is append-only: rows can be added but never changed.', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- Removes a saved login from Vault (tools and tool accounts).
create or replace function public.purge_vault_secret(p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets where name = p_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tools
-- ---------------------------------------------------------------------------
create or replace function public.purge_tool_account(p_account uuid, p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not p_force and not exists (
    select 1 from public.tool_accounts where id = p_account and status = 'archived'
  ) then
    raise exception 'Only archived accounts can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.tool_reveals where account_id = p_account;
  delete from public.tool_account_events where account_id = p_account;
  delete from public.tool_account_people where account_id = p_account;
  delete from public.tool_account_teams where account_id = p_account;
  perform public.purge_vault_secret('tool_account_login:' || p_account::text);
  delete from public.tool_accounts where id = p_account;
end;
$$;

create or replace function public.purge_tool(p_tool uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  if not exists (select 1 from public.tools where id = p_tool and status in ('archived', 'declined')) then
    raise exception 'Only archived tools can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  for v_account in select id from public.tool_accounts where tool_id = p_tool loop
    perform public.purge_tool_account(v_account, true);
  end loop;
  delete from public.tool_reveals where tool_id = p_tool;
  delete from public.tool_access where tool_id = p_tool;
  delete from public.tool_teams where tool_id = p_tool;
  perform public.purge_vault_secret('tool_login:' || p_tool::text);
  delete from public.tools where id = p_tool;
end;
$$;

-- ---------------------------------------------------------------------------
-- Projects (their sub tasks stay as normal tasks)
-- ---------------------------------------------------------------------------
create or replace function public.purge_project_task(p_id uuid, p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not p_force and not exists (
    select 1 from public.project_tasks where id = p_id and archived_at is not null
  ) then
    raise exception 'Only archived tasks can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  update public.tasks set project_task_id = null where project_task_id = p_id;
  delete from public.project_tasks where id = p_id;
end;
$$;

create or replace function public.purge_project(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task uuid;
begin
  if not exists (select 1 from public.projects where id = p_id and archived_at is not null) then
    raise exception 'Only archived projects can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  for v_task in select id from public.project_tasks where project_id = p_id loop
    perform public.purge_project_task(v_task, true);
  end loop;
  delete from public.projects where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Notes: returns the stored files nobody else uses any more (the server removes
-- them from storage). A recording also sent to a chat stays for that chat.
-- ---------------------------------------------------------------------------
create or replace function public.purge_note(p_note uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths text[];
begin
  if not exists (select 1 from public.notes where id = p_note and archived_at is not null) then
    raise exception 'Only archived notes can be deleted' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  select coalesce(array_agg(storage_path), '{}') into v_paths from public.note_files where note_id = p_note;
  delete from public.note_files where note_id = p_note;
  delete from public.notes where id = p_note;
  return query
    select p from unnest(v_paths) as p
    where not exists (select 1 from public.files f where f.storage_path = p)
      and not exists (select 1 from public.note_files n where n.storage_path = p);
end;
$$;

-- ---------------------------------------------------------------------------
-- Chat message (for everyone): returns its stored file if nobody else uses it.
-- ---------------------------------------------------------------------------
create or replace function public.purge_message(p_message uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file uuid;
  v_path text;
begin
  select file_id into v_file from public.messages where id = p_message;
  if not found then
    raise exception 'Message not found' using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.message_edits where message_id = p_message;
  delete from public.message_hidden where message_id = p_message;
  delete from public.message_reactions where message_id = p_message;
  delete from public.message_stars where message_id = p_message;
  delete from public.message_translations where message_id = p_message;
  update public.messages set reply_to = null where reply_to = p_message;
  delete from public.messages where id = p_message;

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

revoke execute on function public.purge_vault_secret(text) from public, anon, authenticated;
revoke execute on function public.purge_tool_account(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.purge_tool(uuid) from public, anon, authenticated;
revoke execute on function public.purge_project_task(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.purge_project(uuid) from public, anon, authenticated;
revoke execute on function public.purge_note(uuid) from public, anon, authenticated;
revoke execute on function public.purge_message(uuid) from public, anon, authenticated;
grant execute on function public.purge_tool_account(uuid, boolean) to service_role;
grant execute on function public.purge_tool(uuid) to service_role;
grant execute on function public.purge_project_task(uuid, boolean) to service_role;
grant execute on function public.purge_project(uuid) to service_role;
grant execute on function public.purge_note(uuid) to service_role;
grant execute on function public.purge_message(uuid) to service_role;
