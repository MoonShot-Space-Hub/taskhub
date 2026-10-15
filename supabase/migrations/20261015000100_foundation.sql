-- =============================================================================
-- MK TaskHub · 0100 · Foundation
-- Extensions, shared types and the generic guard triggers used by every table:
--   * forbid_delete / forbid_truncate  -> "nothing is ever deleted" (golden rule 3)
--   * append_only                      -> history, comments, messages, logs never change
--   * touch_updated_at                 -> keeps updated_at current
-- =============================================================================

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared enum types
-- ---------------------------------------------------------------------------

-- Stored access level. "Team lead" is not a level: a person leads a team when they
-- have an active row in team_leads (admins pick leads in the app).
create type public.access_level as enum ('FOUNDER', 'MANAGER', 'ADMIN', 'MEMBER', 'SYSTEM');

create type public.task_status as enum (
  'not_started', 'in_progress', 'blocked', 'on_hold', 'done', 'cancelled'
);

create type public.task_priority as enum ('low', 'medium', 'high');

create type public.task_source as enum (
  'app', 'assistant', 'message', 'photo', 'pdf', 'voice', 'meeting'
);

create type public.approval_kind as enum ('more_time', 'cross_team');
create type public.approval_status as enum ('pending', 'approved', 'declined');

create type public.conversation_kind as enum ('dm', 'group', 'team', 'announcement', 'assistant');

create type public.file_provider as enum ('google_drive', 'supabase');

-- Who may see a file or a document.
--   company      everyone signed in
--   team         people in that team (+ company-wide viewers)
--   task         whoever can see the linked task
--   conversation members of the linked conversation
--   leaders      founders, manager and admins only
create type public.visibility as enum ('company', 'team', 'task', 'conversation', 'leaders');

create type public.ai_provider as enum ('anthropic', 'openai');

-- ---------------------------------------------------------------------------
-- India time helpers (golden rule 7)
-- ---------------------------------------------------------------------------

-- Today's business date in India.
create or replace function public.ist_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- ---------------------------------------------------------------------------
-- Generic guard triggers
-- ---------------------------------------------------------------------------

create or replace function public.forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Deleting is not allowed in MK TaskHub (table %). Cancel, switch off or archive instead.',
    tg_table_name
    using errcode = 'P0001';
end;
$$;

create or replace function public.forbid_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Emptying table % is not allowed in MK TaskHub.', tg_table_name
    using errcode = 'P0001';
end;
$$;

create or replace function public.append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table % is append-only: rows can be added but never changed.', tg_table_name
    using errcode = 'P0001';
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Attaches the no-delete / no-truncate guards to a table in one call.
create or replace function public.protect_from_delete(p_table regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger %I before delete on %s for each row execute function public.forbid_delete()',
    'no_delete', p_table);
  execute format(
    'create trigger %I before truncate on %s for each statement execute function public.forbid_truncate()',
    'no_truncate', p_table);
end;
$$;

-- Attaches the append-only guard (no updates) plus the no-delete guards.
create or replace function public.protect_append_only(p_table regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.protect_from_delete(p_table);
  execute format(
    'create trigger %I before update on %s for each row execute function public.append_only()',
    'append_only', p_table);
end;
$$;

-- ---------------------------------------------------------------------------
-- Actor of the current request (golden rule 5)
-- The server writes with the service-role key and sends the acting employee in the
-- x-actor-employee-id header. The header is trusted ONLY for the service role;
-- anything else falls back to the signed-in user, and edits made directly in the
-- Supabase dashboard have no actor at all (recorded as "Manual").
-- ---------------------------------------------------------------------------

create or replace function public.request_actor_id()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  v_header text;
begin
  if v_role = 'service_role' then
    v_header := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-actor-employee-id';
    if v_header ~* '^[0-9a-f-]{36}$' then
      return v_header::uuid;
    end if;
    return null;
  end if;
  return null;
end;
$$;
