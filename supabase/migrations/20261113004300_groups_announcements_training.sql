-- =============================================================================
-- MV Connect · 4300 · Version 2.10 (owner, 2026-11-13)
--   1. The Super Admin is in every group — every team group and every group anyone
--      makes, old and new — as a group admin, and cannot be removed or leave.
--      Private 1-to-1 chats are not touched.
--   2. Announcements: only the Super Admin and the people the Super Admin picks
--      (announcement_posters) can post; everyone else reads.
--   3. Trainings: a meeting with kind = 'training', made only by the Super Admin for
--      one or more departments (team_ids); the Super Admin marks who attended.
-- Nothing is deleted: posters are "removed" with removed_at.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Super Admin in every group
-- ---------------------------------------------------------------------------

-- Joins one Super Admin (or all of them) to every team group and made group.
create or replace function public.sync_super_admin_groups(p_employee uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversation_members (conversation_id, employee_id, role)
  select c.id, e.id, 'admin'
    from public.conversations c
    cross join public.employees e
   where c.kind in ('group', 'team')
     and e.access_level = 'SUPER_ADMIN' and e.active and not e.is_hidden
     and (p_employee is null or e.id = p_employee)
  on conflict (conversation_id, employee_id) do update
     set left_at = null, role = 'admin';
end;
$$;

-- A new group or team group gets the Super Admin straight away.
create or replace function public.on_conversation_created_add_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('group', 'team') then
    insert into public.conversation_members (conversation_id, employee_id, role)
    select new.id, e.id, 'admin'
      from public.employees e
     where e.access_level = 'SUPER_ADMIN' and e.active and not e.is_hidden
    on conflict (conversation_id, employee_id) do update set left_at = null, role = 'admin';
  end if;
  return new;
end;
$$;

create trigger conversations_add_super_admin
  after insert on public.conversations
  for each row execute function public.on_conversation_created_add_super_admin();

-- Someone becomes Super Admin (or is switched back on) → into every group.
create or replace function public.on_employee_level_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.access_level = 'SUPER_ADMIN' and new.active and not new.is_hidden then
    perform public.sync_super_admin_groups(new.id);
  end if;
  return new;
end;
$$;

create trigger employees_super_admin_groups
  after insert or update of access_level, active, is_hidden on public.employees
  for each row execute function public.on_employee_level_changed();

-- The Super Admin cannot be removed from (or leave) a group or team group, and stays
-- an admin there. Switched-off people still leave as before.
create or replace function public.keep_super_admin_in_groups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
       select 1 from public.employees e
        where e.id = new.employee_id
          and e.access_level = 'SUPER_ADMIN' and e.active and not e.is_hidden)
     and exists (
       select 1 from public.conversations c
        where c.id = new.conversation_id and c.kind in ('group', 'team')) then
    new.left_at := null;
    new.role := 'admin';
  end if;
  return new;
end;
$$;

create trigger conversation_members_keep_super_admin
  before update on public.conversation_members
  for each row execute function public.keep_super_admin_in_groups();

-- Team groups: the team sync must not take the Super Admin out of other teams' groups.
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
  v_super boolean;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    return;
  end if;

  perform public.ensure_team_conversations();
  v_teams := case when v_emp.active and not v_emp.is_hidden
                  then public.employee_team_ids(p_employee) else '{}' end;
  v_super := v_emp.access_level = 'SUPER_ADMIN' and v_emp.active and not v_emp.is_hidden;

  for v_conv in
    select c.id, c.kind, c.team_id from public.conversations c where c.kind in ('team', 'announcement')
  loop
    if (v_conv.kind = 'team' and (v_conv.team_id = any (v_teams) or v_super))
       or (v_conv.kind = 'announcement' and v_emp.active and not v_emp.is_hidden) then
      perform public.join_conversation(v_conv.id, p_employee);
      update public.conversation_members
         set is_guest = false
       where conversation_id = v_conv.id and employee_id = p_employee and is_guest;
    else
      update public.conversation_members
         set left_at = now()
       where conversation_id = v_conv.id and employee_id = p_employee and left_at is null
         and (not is_guest or not (v_emp.active and not v_emp.is_hidden));
    end if;
  end loop;
  if v_super then
    perform public.sync_super_admin_groups(p_employee);
  end if;
end;
$$;

-- Old groups: add the Super Admin to all of them now.
select public.sync_super_admin_groups();

-- ---------------------------------------------------------------------------
-- 2. Who may post announcements
-- ---------------------------------------------------------------------------

create table public.announcement_posters (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  added_by uuid not null references public.employees (id),
  added_at timestamptz not null default now(),
  removed_by uuid references public.employees (id),
  removed_at timestamptz
);
create unique index announcement_posters_one_live on public.announcement_posters (employee_id)
  where removed_at is null;
select public.protect_from_delete('public.announcement_posters');

alter table public.announcement_posters enable row level security;
create policy "Signed-in people see who may post announcements" on public.announcement_posters
  for select to authenticated
  using (public.current_employee_id() is not null);
revoke insert, update, delete, truncate, references, trigger
  on public.announcement_posters from authenticated;
revoke all on public.announcement_posters from anon;
grant select on public.announcement_posters to authenticated;

-- The Super Admin + the people the Super Admin picked. (Before: Admins, Manager, HR Admin.)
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
       or public.employee_level(p_employee) in ('SUPER_ADMIN', 'SYSTEM')
       or exists (select 1 from public.announcement_posters p
                   where p.employee_id = p_employee and p.removed_at is null)
     )
$$;

-- ---------------------------------------------------------------------------
-- 3. Trainings (meetings with kind = 'training')
-- ---------------------------------------------------------------------------

alter table public.meetings
  add column kind text not null default 'meeting' check (kind in ('meeting', 'training')),
  add column team_ids uuid[] not null default '{}';   -- the departments a training is for
create index meetings_training_idx on public.meetings (starts_at) where kind = 'training';

alter table public.meeting_attendees
  add column attended boolean,                        -- null = not marked yet
  add column attendance_marked_by uuid references public.employees (id),
  add column attendance_marked_at timestamptz;

-- New functions: signed-in people and the public cannot call them directly.
revoke execute on function public.sync_super_admin_groups(uuid) from public, anon, authenticated;
revoke execute on function public.on_conversation_created_add_super_admin() from public, anon, authenticated;
revoke execute on function public.on_employee_level_changed() from public, anon, authenticated;
revoke execute on function public.keep_super_admin_in_groups() from public, anon, authenticated;
