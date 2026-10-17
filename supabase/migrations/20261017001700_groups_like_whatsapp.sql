-- =============================================================================
-- MK TaskHub · 1700 · Groups like WhatsApp
-- Owner (2026-10-17): proper groups with admins who add / remove people, a group
-- for every team (already automatic) and one automatic group of all HODs + the
-- Manager, Admins and Super Admin. Anyone may still make a small group.
--   * conversation_members.role: 'admin' (manages the group) or 'member'.
--   * conversation_members.is_guest: added by hand to a team group (the automatic
--     team sync never removes guests).
--   * conversations.description and conversations.system_key ('hods' = All HODs).
-- Nothing is deleted: removing or leaving sets left_at.
-- =============================================================================

alter table public.conversations
  add column description text not null default '' check (char_length(description) <= 500),
  add column system_key text unique;

alter table public.conversation_members
  add column role text not null default 'member' check (role in ('member', 'admin')),
  add column is_guest boolean not null default false;

-- Whoever made a group so far becomes its admin.
update public.conversation_members m
   set role = 'admin'
  from public.conversations c
 where c.id = m.conversation_id and c.kind = 'group' and m.employee_id = c.created_by;

-- Team groups: the sync adds / removes team members but leaves guests alone.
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
end;
$$;

-- ---------------------------------------------------------------------------
-- "All HODs": every active HOD + Manager + Admins + Super Admin, kept up to date.
-- ---------------------------------------------------------------------------

insert into public.conversations (kind, title, system_key, description)
values ('group', 'All HODs', 'hods', 'HODs, Manager, Admins and Super Admin')
on conflict (system_key) do nothing;

create or replace function public.sync_hods_group()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv uuid;
begin
  select id into v_conv from public.conversations where system_key = 'hods';
  if v_conv is null then
    return;
  end if;

  -- Join everyone who should be in it.
  perform public.join_conversation(v_conv, e.id)
    from public.employees e
   where e.active and not e.is_hidden
     and (e.access_level in ('MANAGER', 'FOUNDER', 'SUPER_ADMIN')
          or exists (select 1 from public.team_leads tl
                      where tl.employee_id = e.id and tl.removed_at is null));

  -- Leaders manage it.
  update public.conversation_members m
     set role = case when e.access_level in ('MANAGER', 'FOUNDER', 'SUPER_ADMIN') then 'admin' else 'member' end
    from public.employees e
   where m.conversation_id = v_conv and m.employee_id = e.id and not m.is_guest;

  -- Anyone who is no longer an HOD / leader leaves (guests stay while active).
  update public.conversation_members m
     set left_at = now()
    from public.employees e
   where m.conversation_id = v_conv and m.employee_id = e.id and m.left_at is null
     and (not e.active or e.is_hidden
          or (not m.is_guest
              and e.access_level not in ('MANAGER', 'FOUNDER', 'SUPER_ADMIN')
              and not exists (select 1 from public.team_leads tl
                               where tl.employee_id = e.id and tl.removed_at is null)));
end;
$$;

create or replace function public.on_leaders_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_hods_group();
  return null;
end;
$$;

create trigger hods_group_on_team_leads
  after insert or update on public.team_leads
  for each statement execute function public.on_leaders_changed();
create trigger hods_group_on_employees
  after update of access_level, active, is_hidden on public.employees
  for each statement execute function public.on_leaders_changed();

revoke execute on function public.sync_hods_group() from public, anon, authenticated;
revoke execute on function public.on_leaders_changed() from public, anon, authenticated;

select public.sync_hods_group();
