-- =============================================================================
-- MK TaskHub · 5500 · Archive a custom group
-- Owner (2026-11-24): Manager, Admin (Founder) and Super Admin may archive a custom
-- group for everyone — nothing is deleted, it only drops off every member's chat list.
-- A leader who is still a member keeps seeing it (so they can restore it); anyone else
-- who still has the chat open can still read it, same as today's rules. HR Admins also
-- rename a custom group now (TypeScript-only change, no DB change needed for that).
-- =============================================================================

alter table public.conversations add column archived_at timestamptz;

-- Same shape as 5200 (exact_unread_counts), plus one new column: company_archived.
drop function if exists public.my_conversations();
create function public.my_conversations()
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
  photo_file_id uuid,
  company_archived boolean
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
        and x.sender_id is distinct from me.id
        and x.deleted_at is null
        and not exists (select 1 from public.message_hidden h
                         where h.message_id = x.id and h.employee_id = me.id)),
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
    c.photo_file_id,
    c.archived_at is not null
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
  join public.employees e4 on e4.id = me.id
  where (mm.cleared_at is null or coalesce(c.last_message_at, c.created_at) > mm.cleared_at)
    -- A group archived company-wide drops off everyone's list except leaders (who may
    -- un-archive it): matches groupPowers().archive in src/lib/permissions.ts.
    and (c.archived_at is null or e4.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER'))
  order by
    mm.pinned_at desc nulls last,
    coalesce(c.last_message_at, c.created_at) desc,
    c.title
$$;

revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;
