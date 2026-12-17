-- =============================================================================
-- MV Connect · 9500 · News: relevance, so the page shows only the top stories
-- Owner, 2026-12-15: "when there are more than 10+ news only show top 8 or 10 most
-- relevant". The connector sends a 0-100 relevance (its `priority_score`: the AI
-- priority, or topic match + source trust + coverage for plain news).
-- =============================================================================

alter table public.research_news
  add column relevance smallint not null default 0 check (relevance between 0 and 100);

create index research_news_relevance_idx on public.research_news (relevance desc, published_at desc);
