-- What the person is actually writing about. Many WhatsApp chats are existing
-- customers asking for links/recordings/refunds - those are not sales leads.
alter table public.leads add column if not exists intent text
  check (intent in ('sales', 'support', 'refund', 'complaint', 'other'));
create index if not exists leads_intent_idx on public.leads (intent);

create or replace function public.leads_apply_scores(p_scores jsonb)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  update leads l set
    score             = (x ->> 'score')::smallint,
    temperature       = nullif(x ->> 'temperature', ''),
    intent            = nullif(x ->> 'intent', ''),
    score_reasons     = x -> 'reasons',
    score_model       = x ->> 'model',
    detected_programs = (select array_agg(v) from jsonb_array_elements_text(coalesce(x -> 'detected_programs', '[]')) v),
    program_code      = coalesce(l.program_code, x -> 'detected_programs' ->> 0),
    scored_at         = now()
  from jsonb_array_elements(p_scores) x
  where l.id = (x ->> 'id')::bigint;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.leads_apply_scores(jsonb) from public, anon, authenticated;
grant execute on function public.leads_apply_scores(jsonb) to service_role;
