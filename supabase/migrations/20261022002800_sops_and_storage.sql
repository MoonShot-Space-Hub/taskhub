-- =============================================================================
-- MK TaskHub · 2800 · SOP library by department + storage usage for the Super Admin
-- Owner (2026-10-22):
--   * SOPs: each department keeps its SOPs (title, steps, optional link / PDF, version).
--     Company-wide SOPs (no department) are for everyone. People read their own
--     departments' SOPs + company-wide ones; leaders read all. The department's HOD,
--     HR Admins, Admins and the Super Admin add and update them. Archived, never deleted.
--   * Storage: how much space files use (chat, notes / recordings, SOP PDFs) and by whom.
-- =============================================================================

create table public.sops (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),          -- null = company-wide
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  link text not null default '' check (link = '' or link ~* '^https?://'),
  pdf_path text check (pdf_path is null or pdf_path like 'sops/%'),
  pdf_name text,
  version integer not null default 1,
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  updated_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sops_team_idx on public.sops (team_id) where archived_at is null;

create trigger sops_touch before update on public.sops
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.sops');

create or replace function public.can_read_sop_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee and e.active
      and (
        p_team is null
        or e.access_level in ('SUPER_ADMIN', 'FOUNDER', 'MANAGER', 'ADMIN')
        or p_team = any (public.employee_team_ids(e.id))
        or p_team = any (public.lead_team_ids(e.id))
      )
  )
$$;

alter table public.sops enable row level security;
create policy "Read SOPs" on public.sops
  for select to authenticated
  using (public.can_read_sop_for(public.current_employee_id(), team_id));
revoke insert, update, delete, truncate, references, trigger on public.sops from authenticated;
revoke all on public.sops from anon;
grant select on public.sops to authenticated;

-- ---------------------------------------------------------------------------
-- Storage usage (server only): bytes per kind and per person in the "chat-files" bucket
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
  )
  select
    case
      when o.name like 'notes/%' then 'notes'
      when o.name like 'sops/%' then 'sops'
      else 'chat'
    end as kind,
    case
      when o.name like 'notes/%' then nullif(split_part(o.name, '/', 2), '')::uuid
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

insert into public.app_settings (key, value, description)
values ('storage_limit_gb', to_jsonb(1), 'Storage plan size in GB (Supabase Free = 1, Pro = 100)')
on conflict (key) do nothing;
