-- =============================================================================
-- MV Connect · 4400 · Version 2.12 fixes for "Super Admin in every group" (4300)
--   * A Super Admin added to a group starts "read up to now", so their unread badge is
--     not the whole history of every group.
--   * Blue ✓✓ in groups and team groups: the Super Admins (who are in every group only to
--     see everything) are not waited for, unless they are the only other member.
--   * Someone who stops being Super Admin goes back to normal team-group membership and
--     is no longer an admin of every group (they stay a member of made groups).
-- =============================================================================

-- Super Admins already added by 4300: read up to now.
update public.conversation_members m
   set last_read_at = now()
  from public.employees e, public.conversations c
 where m.employee_id = e.id and c.id = m.conversation_id
   and e.access_level = 'SUPER_ADMIN' and m.last_read_at is null
   and c.kind in ('group', 'team');

create or replace function public.sync_super_admin_groups(p_employee uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversation_members (conversation_id, employee_id, role, last_read_at)
  select c.id, e.id, 'admin', now()
    from public.conversations c
    cross join public.employees e
   where c.kind in ('group', 'team')
     and e.access_level = 'SUPER_ADMIN' and e.active and not e.is_hidden
     and (p_employee is null or e.id = p_employee)
  on conflict (conversation_id, employee_id) do update
     set left_at = null, role = 'admin',
         last_read_at = coalesce(public.conversation_members.last_read_at, now());
end;
$$;

create or replace function public.on_conversation_created_add_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('group', 'team') then
    insert into public.conversation_members (conversation_id, employee_id, role, last_read_at)
    select new.id, e.id, 'admin', now()
      from public.employees e
     where e.access_level = 'SUPER_ADMIN' and e.active and not e.is_hidden
    on conflict (conversation_id, employee_id) do update set left_at = null, role = 'admin';
  end if;
  return new;
end;
$$;

-- Level changes: becoming Super Admin → every group; leaving it → normal again.
create or replace function public.on_employee_level_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.access_level = 'SUPER_ADMIN' and new.active and not new.is_hidden then
    perform public.sync_super_admin_groups(new.id);
  elsif tg_op = 'UPDATE' and old.access_level = 'SUPER_ADMIN'
        and new.access_level <> 'SUPER_ADMIN' then
    -- Team groups follow their teams again; in made groups they stay, as a member.
    perform public.sync_employee_conversations(new.id);
    update public.conversation_members m
       set role = 'member'
      from public.conversations c
     where c.id = m.conversation_id and c.kind = 'group' and c.system_key is null
       and m.employee_id = new.id and c.created_by is distinct from new.id;
  end if;
  return new;
end;
$$;

-- Chat list: "read by everyone" (✓✓) in groups does not wait for the Super Admins.
create or replace function public.my_conversations()
returns table (
  id uuid,
  kind public.conversation_kind,
  title text,
  team_id uuid,
  other_employee_id uuid,
  member_count integer,
  last_message_at timestamptz,
  last_body text,
  last_sender_id uuid,
  last_file_mime text,
  unread integer,
  pinned boolean,
  others_read_at timestamptz,
  muted boolean,
  archived boolean,
  photo_file_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select public.current_employee_id() as id)
  select
    c.id,
    c.kind,
    c.title,
    c.team_id,
    (select m2.employee_id from public.conversation_members m2
      where c.kind = 'dm' and m2.conversation_id = c.id and m2.employee_id <> me.id
      limit 1),
    (select count(*)::int from public.conversation_members m3
      where m3.conversation_id = c.id and m3.left_at is null),
    c.last_message_at,
    coalesce((select e.body from public.message_edits e where e.message_id = last.id
              order by e.id desc limit 1), last.body),
    last.sender_id,
    (select f.mime from public.files f where f.id = last.file_id),
    (select count(*)::int from public.messages x
      where x.conversation_id = c.id
        and (mm.last_read_at is null or x.created_at > mm.last_read_at)
        and (mm.cleared_at is null or x.created_at > mm.cleared_at)
        and x.sender_id is distinct from me.id),
    mm.pinned_at is not null,
    (with others as (
       select o.last_read_at,
              (c.kind in ('group', 'team') and e.access_level = 'SUPER_ADMIN') as observer
         from public.conversation_members o
         join public.employees e on e.id = o.employee_id
        where o.conversation_id = c.id and o.employee_id <> me.id and o.left_at is null),
     counted as (
       select last_read_at from others
        where not observer or not exists (select 1 from others where not observer))
     select case when bool_or(last_read_at is null) then null else min(last_read_at) end
       from counted),
    mm.muted_until is not null and mm.muted_until > now(),
    mm.archived_at is not null,
    c.photo_file_id
  from me
  join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null
  join public.conversations c on c.id = mm.conversation_id
  left join lateral (
    select x.id, x.body, x.sender_id, x.file_id from public.messages x
    where x.conversation_id = c.id
      and (mm.cleared_at is null or x.created_at > mm.cleared_at)
      and not exists (select 1 from public.message_hidden h
                       where h.message_id = x.id and h.employee_id = me.id)
    order by x.created_at desc
    limit 1
  ) last on true
  where mm.cleared_at is null or coalesce(c.last_message_at, c.created_at) > mm.cleared_at
  order by
    mm.pinned_at desc nulls last,
    coalesce(c.last_message_at, c.created_at) desc,
    c.title
$$;

revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;
revoke execute on function public.sync_super_admin_groups(uuid) from public, anon, authenticated;
revoke execute on function public.on_conversation_created_add_super_admin() from public, anon, authenticated;
revoke execute on function public.on_employee_level_changed() from public, anon, authenticated;
