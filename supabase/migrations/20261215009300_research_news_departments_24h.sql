-- =============================================================================
-- MV Connect · 9300 · News: each department sees only its own news; keep 24 hours
-- Owner, 2026-12-15: "keep it department wise only the super admin will see all, rest
-- the department like sales will see only sales news" and "dont save the news in db ...
-- only 24 hours will stay on db ... so there is no backend or db load".
--
-- * `team_ids`: the MV Connect teams a story is for, set by the server from the
--   research department (`NEWS_DEPARTMENT_TEAMS` in src/lib/research-news.ts).
--   Super Admin reads everything; everyone else only stories for a team they belong
--   to or lead (`can_read_research_news`).
-- * News is outside content, not company records, so the owner's 24-hour rule
--   applies instead of golden rule 3: an hourly pg_cron job inside the database
--   deletes anything older than 24 hours (no Worker involved).
-- * Leaner rows: the full payload and the unused AI fields are dropped; existing
--   rows are cleared (the connector re-sends the last 24 hours).
-- =============================================================================

delete from public.research_news;

alter table public.research_news
  drop column payload,
  drop column key_takeaways,
  drop column why_it_matters,
  drop column priority_score,
  drop column ai_generated,
  drop column content_notice,
  drop column category,
  add column team_ids uuid[] not null default '{}';

create index research_news_team_ids_idx on public.research_news using gin (team_ids);

create or replace function public.can_read_research_news(p_team_ids uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
     where e.id = public.current_employee_id()
       and e.active
       and (
         e.access_level = 'SUPER_ADMIN'
         or p_team_ids && (public.employee_team_ids(e.id) || public.lead_team_ids(e.id))
       )
  )
$$;

revoke execute on function public.can_read_research_news(uuid[]) from public, anon;
grant execute on function public.can_read_research_news(uuid[]) to authenticated;

drop policy "Read research news" on public.research_news;
create policy "Read research news" on public.research_news
  for select to authenticated
  using (archived_at is null and public.can_read_research_news(team_ids));

select cron.schedule(
  'research-news-24h',
  '17 * * * *',
  $$delete from public.research_news
     where coalesce(published_at, received_at) < now() - interval '24 hours'$$
);
