-- =============================================================================
-- MV Connect · 9200 · Knowledge → News (MV Research Lab connector)
-- Owner, 2026-12-15: "i have made an mv research lab ... its a news based which
-- gives latest news as per department add news section as per mv connect theme add
-- in the knowledge section . its just news make it a connecter".
--
-- The MV Research Lab connector (a separate service) PUSHES news here through
-- /api/integrations/research/* (Bearer RESEARCH_CONNECTOR_TOKEN, service-role
-- writes only). Everyone signed in may read it. Nothing is ever deleted (golden
-- rule 3): a story is updated in place by its stable external_id; archived_at is
-- there to hide one later without losing it.
-- =============================================================================

create table public.research_news (
  external_id text primary key check (char_length(external_id) between 8 and 80),
  title text not null check (char_length(title) between 1 and 500),
  department text not null check (char_length(department) between 1 and 120),
  category text check (char_length(category) <= 120),
  source text not null check (char_length(source) between 1 and 200),
  source_url text not null check (source_url ~ '^https?://' and char_length(source_url) <= 2000),
  published_at timestamptz,
  summary text check (char_length(summary) <= 4000),
  key_takeaways jsonb not null default '[]'::jsonb check (jsonb_typeof(key_takeaways) = 'array'),
  why_it_matters text check (char_length(why_it_matters) <= 2000),
  priority_score smallint not null default 0 check (priority_score between 0 and 100),
  ai_generated boolean not null default false,
  content_notice text check (char_length(content_notice) <= 500),
  payload jsonb not null, -- the full payload as received, for anything shown later
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index research_news_published_idx
  on public.research_news (coalesce(published_at, received_at) desc);
create index research_news_department_idx
  on public.research_news (department, coalesce(published_at, received_at) desc);

alter table public.research_news enable row level security;

create policy "Read research news" on public.research_news
  for select to authenticated
  using (archived_at is null and public.current_employee_id() is not null);

revoke all on public.research_news from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.research_news from authenticated;
grant select on public.research_news to authenticated;
