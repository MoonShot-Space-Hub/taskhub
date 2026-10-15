-- =============================================================================
-- MK TaskHub · 0500 · Notifications, AI, reports, jobs and knowledge base
-- notifications (only read_at may change), push_subscriptions (the only table
-- where rows may be removed: expired devices), followups, reports, job_runs,
-- ai_settings, ai_runs (append-only log), ai_suggestions, documents and
-- knowledge_chunks (pgvector) with rag_search_for().
-- =============================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  kind text not null,              -- e.g. task_assigned, approval_requested, new_dm
  title text not null,
  body text not null default '',
  link text not null default '',   -- in-app path, e.g. /tasks?open=T-00042
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_employee_idx on public.notifications (employee_id, created_at desc);
create index notifications_unread_idx on public.notifications (employee_id) where read_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_employee_idx on public.push_subscriptions (employee_id);

create table public.followups (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),   -- who gets reminded
  created_by uuid references public.employees (id),
  task_id uuid references public.tasks (id),
  message text not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'cancelled')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index followups_due_idx on public.followups (due_at) where status = 'pending';

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('daily_briefing', 'monday_report', 'weekly_insights', 'early_warning')),
  scope text not null check (scope in ('person', 'team', 'company')),
  employee_id uuid references public.employees (id),  -- who it was made for
  team_id uuid references public.teams (id),
  period_start date not null,
  period_end date not null,
  body text not null default '',
  data jsonb not null default '{}',                   -- the SQL numbers the text is based on
  ai_generated boolean not null default false,
  created_at timestamptz not null default now()
);
create index reports_employee_idx on public.reports (employee_id, kind, created_at desc);

-- One row per job run. run_key is the IST date for daily jobs, or the time slot for
-- frequent jobs, so the same run can never happen twice.
create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  run_key text not null,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  details jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (job, run_key)
);

create table public.ai_settings (
  feature text primary key,
  enabled boolean not null default true,
  provider public.ai_provider not null,
  model text,                        -- null = use the env default for that provider
  description text not null default '',
  updated_by uuid references public.employees (id),
  updated_at timestamptz not null default now()
);

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  feature text not null,
  employee_id uuid references public.employees (id),
  provider public.ai_provider not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  duration_ms integer not null default 0,
  status text not null check (status in ('ok', 'error', 'refused', 'rate_limited')),
  error text,
  tools jsonb not null default '[]',   -- tool names called during the run
  cost_usd numeric(12, 6),
  created_at timestamptz not null default now()
);
create index ai_runs_month_idx on public.ai_runs (created_at, feature);
create index ai_runs_employee_idx on public.ai_runs (employee_id, created_at);

create table public.ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  kind text not null,                -- e.g. tasks_from_photo, tasks_from_meeting
  created_by uuid not null references public.employees (id),
  source text not null default '',   -- what it came from (file id, message id, text)
  source_ref jsonb not null default '{}',
  proposed jsonb not null,           -- proposed tasks
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_suggestions_owner_idx on public.ai_suggestions (created_by, status);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null unique references public.files (id),
  title text not null,
  team_id uuid references public.teams (id),
  visibility public.visibility not null default 'company',
  status text not null default 'pending' check (status in ('pending', 'indexed', 'failed', 'archived')),
  indexed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (visibility in ('company', 'team', 'leaders')),
  check (visibility <> 'team' or team_id is not null)
);

-- Derived search index for documents. Rebuilt when a document is re-indexed, so the
-- server may replace these rows (they are a cache of the document, not business data).
create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id),
  chunk_index integer not null,
  content text not null,
  embedding extensions.vector(1536) not null,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);
create index knowledge_chunks_embedding_idx on public.knowledge_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

create trigger followups_touch before update on public.followups
  for each row execute function public.touch_updated_at();
create trigger ai_settings_touch before update on public.ai_settings
  for each row execute function public.touch_updated_at();
create trigger ai_suggestions_touch before update on public.ai_suggestions
  for each row execute function public.touch_updated_at();
create trigger documents_touch before update on public.documents
  for each row execute function public.touch_updated_at();

select public.protect_from_delete('public.notifications');
select public.protect_from_delete('public.followups');
select public.protect_from_delete('public.job_runs');
select public.protect_from_delete('public.ai_settings');
select public.protect_from_delete('public.ai_suggestions');
select public.protect_from_delete('public.documents');
select public.protect_append_only('public.reports');
select public.protect_append_only('public.ai_runs');
-- push_subscriptions and knowledge_chunks may lose rows (expired devices / re-indexing),
-- but never in bulk.
create trigger no_truncate before truncate on public.push_subscriptions
  for each statement execute function public.forbid_truncate();
create trigger no_truncate before truncate on public.knowledge_chunks
  for each statement execute function public.forbid_truncate();

-- Notifications: only read_at may change, and only from empty to a time.
create or replace function public.notifications_only_read_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
    raise exception 'Notifications can only be marked as read.' using errcode = 'P0001';
  end if;
  if old.read_at is not null and new.read_at is distinct from old.read_at then
    raise exception 'A read notification stays read.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger notifications_read_only before update on public.notifications
  for each row execute function public.notifications_only_read_at();

-- ---------------------------------------------------------------------------
-- Default AI settings (all features on; admins can change them in the app)
-- ---------------------------------------------------------------------------

insert into public.ai_settings (feature, enabled, provider, description) values
  ('assistant', true, 'anthropic', 'Task Assistant chat'),
  ('smart_create', true, 'anthropic', 'Fill the task form from one sentence'),
  ('voice', true, 'openai', 'Voice notes to text'),
  ('photo', true, 'openai', 'Photo to tasks'),
  ('pdf', true, 'anthropic', 'PDF summary, dates, tasks and questions'),
  ('translate', true, 'anthropic', 'Translate messages'),
  ('catch_up', true, 'anthropic', 'Catch me up on a chat'),
  ('daily_briefing', true, 'anthropic', 'Daily briefing'),
  ('early_warning', true, 'anthropic', 'Tasks likely to be late'),
  ('meeting', true, 'anthropic', 'Meeting notes to tasks'),
  ('weekly_insights', true, 'anthropic', 'Weekly insights for founders and manager'),
  ('embeddings', true, 'openai', 'Search index for company documents'),
  ('ask_documents', true, 'anthropic', 'Ask our documents');

-- ---------------------------------------------------------------------------
-- Knowledge visibility and search
-- ---------------------------------------------------------------------------

create or replace function public.can_see_document_for(p_employee uuid, p_document uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    join public.employees e on e.id = p_employee and e.active
    where d.id = p_document
      and d.status <> 'archived'
      and (
        public.has_company_view_for(p_employee)
        or d.visibility = 'company'
        or (d.visibility = 'team' and d.team_id = any (public.employee_team_ids(p_employee)))
      )
  )
$$;

-- Nearest chunks the employee is allowed to see. Called by the server only.
create or replace function public.rag_search_for(
  p_employee uuid,
  p_embedding extensions.vector(1536),
  p_count integer default 8,
  p_visibilities public.visibility[] default null
)
returns table (chunk_id uuid, document_id uuid, title text, content text, similarity double precision)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, d.id, d.title, c.content,
         1 - (c.embedding operator(extensions.<=>) p_embedding) as similarity
  from public.knowledge_chunks c
  join public.documents d on d.id = c.document_id
  where public.can_see_document_for(p_employee, d.id)
    and (p_visibilities is null or d.visibility = any (p_visibilities))
  order by c.embedding operator(extensions.<=>) p_embedding
  limit least(greatest(p_count, 1), 50)
$$;
revoke execute on function public.rag_search_for(uuid, extensions.vector, integer, public.visibility[])
  from authenticated, anon, public;

-- ---------------------------------------------------------------------------
-- Row Level Security (read-only for signed-in users)
-- ---------------------------------------------------------------------------

alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.followups enable row level security;
alter table public.reports enable row level security;
alter table public.job_runs enable row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_suggestions enable row level security;
alter table public.documents enable row level security;
alter table public.knowledge_chunks enable row level security;

create policy "Own notifications" on public.notifications
  for select to authenticated using (employee_id = public.current_employee_id());

create policy "Own devices" on public.push_subscriptions
  for select to authenticated using (employee_id = public.current_employee_id());

create policy "Own follow-ups" on public.followups
  for select to authenticated
  using (employee_id = public.current_employee_id() or created_by = public.current_employee_id());

create policy "Reports made for me or my scope" on public.reports
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or (scope = 'team' and team_id = any (public.lead_team_ids(public.current_employee_id())))
    or (scope = 'company'
        and public.employee_level(public.current_employee_id()) in ('FOUNDER', 'MANAGER'))
  );

create policy "Leaders see job runs" on public.job_runs
  for select to authenticated using (public.has_company_view());

create policy "Employees read AI settings" on public.ai_settings
  for select to authenticated using (public.current_employee_id() is not null);

create policy "Own AI usage, leaders see all" on public.ai_runs
  for select to authenticated
  using (employee_id = public.current_employee_id() or public.has_company_view());

create policy "Own AI suggestions" on public.ai_suggestions
  for select to authenticated using (created_by = public.current_employee_id());

create policy "See allowed documents" on public.documents
  for select to authenticated
  using (public.can_see_document_for(public.current_employee_id(), id));

create policy "See chunks of allowed documents" on public.knowledge_chunks
  for select to authenticated
  using (public.can_see_document_for(public.current_employee_id(), document_id));

-- Real time for the notification bell.
alter publication supabase_realtime add table public.notifications;
