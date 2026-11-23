-- =============================================================================
-- MV Connect · 5300 · Version 2.23: training files get their own line on Storage
-- Training PDFs and step pictures (trainings/<id>/… in "chat-files", Version 2.20 / 2.21)
-- were counted as "Chat files" on the Super Admin's Storage page. Same function as 2800,
-- with one more kind: 'trainings' (who uploaded is not kept per file, so no person).
-- =============================================================================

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
