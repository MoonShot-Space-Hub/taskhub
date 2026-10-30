-- =============================================================================
-- MK TaskHub · 3700 · Version 1.6: Docs — simple shared pages (owner, 2026-10-30)
--   * docs: a page with a title and simple formatted text (headings, lists, checklists,
--     links). team_id = a team's page; null = company-wide.
--   * doc_versions: a copy of every saved version (see and bring back old versions).
--   * doc_comments: comments under a page (append-only).
--   * Seeing: company-wide pages → everyone; team pages → the team, its HOD, and the
--     company view. Changing: whoever can see a team page; company-wide pages → HR Admins,
--     Admins, the Manager and the Super Admin (checked by the server).
--   * Nothing is deleted: pages are archived, versions and comments only grow.
-- =============================================================================

create table public.docs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),          -- null = company-wide
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null default '' check (char_length(body) <= 100000),
  version integer not null default 1,
  pinned boolean not null default false,
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  updated_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index docs_team_idx on public.docs (team_id, updated_at desc) where archived_at is null;

create table public.doc_versions (
  id bigint generated always as identity primary key,
  doc_id uuid not null references public.docs (id),
  version integer not null,
  title text not null,
  body text not null,
  edited_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  unique (doc_id, version)
);

create table public.doc_comments (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.docs (id),
  author_id uuid not null references public.employees (id),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index doc_comments_doc_idx on public.doc_comments (doc_id, created_at);

create trigger docs_touch before update on public.docs
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.docs');
select public.protect_append_only('public.doc_versions');
select public.protect_append_only('public.doc_comments');

-- Every saved version is kept (written by the database, so it can't be skipped).
create or replace function public.docs_keep_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.title is distinct from old.title
     or new.body is distinct from old.body then
    insert into public.doc_versions (doc_id, version, title, body, edited_by)
    values (new.id, new.version, new.title, new.body,
            coalesce(public.request_actor_id(), new.updated_by, new.created_by));
  end if;
  return new;
end;
$$;

create trigger docs_versions after insert or update on public.docs
  for each row execute function public.docs_keep_version();
revoke execute on function public.docs_keep_version() from public, anon, authenticated;

create or replace function public.can_read_doc_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees e where e.id = p_employee and e.active)
     and (p_team is null
          or public.has_company_view_for(p_employee)
          or p_team = any (public.employee_team_ids(p_employee))
          or p_team = any (public.lead_team_ids(p_employee)))
$$;
revoke execute on function public.can_read_doc_for(uuid, uuid) from public, anon;
grant execute on function public.can_read_doc_for(uuid, uuid) to authenticated;

alter table public.docs enable row level security;
alter table public.doc_versions enable row level security;
alter table public.doc_comments enable row level security;

create policy "See docs I may read" on public.docs
  for select to authenticated
  using (public.can_read_doc_for(public.current_employee_id(), team_id));

create policy "See versions of docs I may read" on public.doc_versions
  for select to authenticated
  using (exists (select 1 from public.docs d
                  where d.id = doc_id
                    and public.can_read_doc_for(public.current_employee_id(), d.team_id)));

create policy "See comments of docs I may read" on public.doc_comments
  for select to authenticated
  using (exists (select 1 from public.docs d
                  where d.id = doc_id
                    and public.can_read_doc_for(public.current_employee_id(), d.team_id)));

revoke insert, update, delete, truncate, references, trigger
  on public.docs, public.doc_versions, public.doc_comments from authenticated;
revoke all on public.docs, public.doc_versions, public.doc_comments from anon;
grant select on public.docs, public.doc_versions, public.doc_comments to authenticated;
