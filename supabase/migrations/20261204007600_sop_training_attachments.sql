-- =============================================================================
-- MV Connect · 7600 · Multiple file attachments & resource links for Trainings/SOPs
-- Owner (2026-12-04): "Add Files" (several, any supported type) and several resource
-- links replace the old single PDF + single link. Additive only:
--   * `sops.pdf_path`/`pdf_name`/`link` and `trainings.pdf_path`/`pdf_name`/`link` are
--     untouched and still read — nothing is migrated, nothing deleted. A record saved
--     before this change keeps showing its old PDF/link exactly as before, alongside
--     any new attachments added from now on (owner: "preserve all existing PDFs and
--     links... do not delete or overwrite existing storage files").
--   * A NEW, dedicated private bucket ("training-sop-files") holds the new attachments
--     instead of growing the shared "chat-files" bucket's 25 MB cap — chat, tasks and
--     notes keep exactly the behaviour and limits they have today (owner: "do not
--     silently increase storage limits"). Its own cap (100 MB) is only a hard outer
--     backstop; the app enforces the real, finer per-category limits documented in
--     src/lib/attachments.ts (25 MB documents, 10 MB images, 50 MB audio, 50 MB
--     archives, 100 MB video).
--   * Two new join tables (`sop_attachments`, `training_attachments`), one row per file
--     or link, mirroring `task_files`' proven shape. Each inherits its parent SOP/
--     Training's own read rule for free: its SELECT policy is a plain EXISTS against
--     `sops`/`trainings`, which Postgres evaluates under THIS caller's own RLS — so a
--     visibility-floor-restricted or department-scoped SOP's attachments are exactly as
--     restricted, with no separate copy of that logic to drift out of sync.
--   * Nothing is ever deleted (golden rule 3): removing an attachment archives it
--     (`archived_at`); `purge_sop`/`purge_training` (AI & Automation team or Super
--     Admin, only once archived) now also delete attachment rows and return their
--     storage paths, so a permanent delete does not orphan files in the new bucket.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- A dedicated, private bucket — isolated from "chat-files" on purpose (see above).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'training-sop-files',
  'training-sop-files',
  false,
  104857600, -- 100 MB hard backstop; finer per-category limits are enforced in the app
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'application/rtf',
    'text/rtf',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/quicktime', 'video/webm',
    'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/mp4',
    'application/zip', 'application/x-zip-compressed',
    'application/vnd.rar', 'application/x-rar-compressed', 'application/x-7z-compressed'
  ]
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- sop_attachments / training_attachments — one row per file or resource link.
-- `kind = 'file'` rows carry storage_path/name/mime/size; `kind = 'link'` rows carry
-- link_url/link_label. `position` orders the single combined list shown to a reader.
-- ---------------------------------------------------------------------------
create table public.sop_attachments (
  id uuid primary key default gen_random_uuid(),
  sop_id uuid not null references public.sops (id),
  kind text not null check (kind in ('file', 'link')),
  storage_path text check (storage_path is null or storage_path like 'sops/%/files/%'),
  name text check (name is null or char_length(name) between 1 and 200),
  mime text,
  size bigint check (size is null or size >= 0),
  link_url text check (
    link_url is null or (char_length(link_url) <= 1000 and link_url ~* '^https?://')
  ),
  link_label text check (link_label is null or char_length(link_label) <= 200),
  position integer not null default 0,
  added_by uuid not null references public.employees (id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'file' or (storage_path is not null and name is not null and mime is not null)),
  check (kind <> 'link' or link_url is not null)
);
create index sop_attachments_sop_idx on public.sop_attachments (sop_id, position)
  where archived_at is null;
select public.protect_from_delete('public.sop_attachments');

create table public.training_attachments (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.trainings (id),
  kind text not null check (kind in ('file', 'link')),
  storage_path text check (storage_path is null or storage_path like 'trainings/%/files/%'),
  name text check (name is null or char_length(name) between 1 and 200),
  mime text,
  size bigint check (size is null or size >= 0),
  link_url text check (
    link_url is null or (char_length(link_url) <= 1000 and link_url ~* '^https?://')
  ),
  link_label text check (link_label is null or char_length(link_label) <= 200),
  position integer not null default 0,
  added_by uuid not null references public.employees (id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'file' or (storage_path is not null and name is not null and mime is not null)),
  check (kind <> 'link' or link_url is not null)
);
create index training_attachments_training_idx on public.training_attachments (training_id, position)
  where archived_at is null;
select public.protect_from_delete('public.training_attachments');

alter table public.sop_attachments enable row level security;
alter table public.training_attachments enable row level security;

-- Inherits the parent SOP/Training's own "Read SOPs"/"Read trainings" policy exactly
-- (department scope, visibility floor, editor-always-reads-their-own) by construction:
-- this EXISTS subquery runs under the calling role's own RLS, not a security-definer
-- bypass, so it is restricted exactly as a direct "select ... from sops" would be.
create policy "Read sop attachments" on public.sop_attachments
  for select to authenticated
  using (exists (select 1 from public.sops s where s.id = sop_attachments.sop_id));
create policy "Read training attachments" on public.training_attachments
  for select to authenticated
  using (exists (select 1 from public.trainings t where t.id = training_attachments.training_id));

revoke insert, update, delete, truncate, references, trigger
  on public.sop_attachments, public.training_attachments from authenticated;
revoke all on public.sop_attachments, public.training_attachments from anon;
grant select on public.sop_attachments, public.training_attachments to authenticated;

-- ---------------------------------------------------------------------------
-- purge_sop / purge_training: also remove attachment rows and return their file
-- paths, so "Delete forever" does not orphan objects in the new bucket. The legacy
-- single pdf_path is still returned exactly as before (still in "chat-files").
-- ---------------------------------------------------------------------------
create or replace function public.purge_sop(p_sop uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_legacy_pdf text;
  v_path text;
begin
  if not exists (select 1 from public.sops where id = p_sop and archived_at is not null) then
    raise exception 'Only archived SOPs can be deleted' using errcode = 'P0001';
  end if;
  select pdf_path into v_legacy_pdf from public.sops where id = p_sop;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.sop_attachments where sop_id = p_sop;
  delete from public.sops where id = p_sop;
  if v_legacy_pdf is not null then
    return next v_legacy_pdf;
  end if;
  for v_path in
    select storage_path from public.sop_attachments
     where sop_id = p_sop and kind = 'file' and storage_path is not null
  loop
    return next v_path;
  end loop;
end;
$$;

create or replace function public.purge_training(p_training uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_legacy_pdf text;
  v_steps jsonb;
  v_path text;
begin
  if not exists (
    select 1 from public.trainings where id = p_training and archived_at is not null
  ) then
    raise exception 'Only archived trainings can be deleted' using errcode = 'P0001';
  end if;
  select pdf_path, steps into v_legacy_pdf, v_steps from public.trainings where id = p_training;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.training_attachments where training_id = p_training;
  delete from public.training_assignments where training_id = p_training;
  delete from public.training_completions where training_id = p_training;
  delete from public.trainings where id = p_training;
  if v_legacy_pdf is not null then
    return next v_legacy_pdf;
  end if;
  for v_path in
    select elem ->> 'image'
      from jsonb_array_elements(coalesce(v_steps, '[]'::jsonb)) as elem
     where elem ->> 'image' is not null
  loop
    return next v_path;
  end loop;
  for v_path in
    select storage_path from public.training_attachments
     where training_id = p_training and kind = 'file' and storage_path is not null
  loop
    return next v_path;
  end loop;
end;
$$;

revoke execute on function public.purge_sop(uuid) from public, anon, authenticated;
revoke execute on function public.purge_training(uuid) from public, anon, authenticated;
grant execute on function public.purge_sop(uuid) to service_role;
grant execute on function public.purge_training(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Storage usage (Super Admin's Storage page): the new bucket gets its own line, same
-- 'sops'/'trainings' kinds the old bucket already reports, so nothing becomes invisible.
-- ---------------------------------------------------------------------------
create or replace function public.storage_usage()
returns table (kind text, employee_id uuid, files bigint, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with objects as (
    select o.name, coalesce((o.metadata ->> 'size')::bigint, 0) as size
    from storage.objects o
    where o.bucket_id = 'chat-files'
    union all
    select o.name, coalesce((o.metadata ->> 'size')::bigint, 0) as size
    from storage.objects o
    where o.bucket_id = 'training-sop-files'
  )
  select
    case
      when o.name like 'notes/%' then 'notes'
      when o.name like 'sops/%' then 'sops'
      when o.name like 'trainings/%' then 'trainings'
      else 'chat'
    end as kind,
    case
      when o.name like 'notes/%' then nullif(split_part(o.name, '/', 2), '')::uuid
      when o.name like 'trainings/%' then null
      else (select f.uploaded_by from public.files f where f.storage_path = o.name
            order by f.created_at limit 1)
    end as employee_id,
    count(*)::bigint as files,
    sum(o.size)::bigint as bytes
  from objects o
  group by 1, 2
$$;
revoke execute on function public.storage_usage() from public, anon, authenticated;
grant execute on function public.storage_usage() to service_role;
