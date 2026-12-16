-- ML upgrade (weak supervision): store the model's "chance this is a real buyer" per lead,
-- and the team's quick feedback (Real lead / Not a lead) used as training labels.

alter table public.leads
  add column if not exists buy_probability real check (buy_probability between 0 and 1),
  add column if not exists team_label text check (team_label in ('good', 'bad')),
  add column if not exists team_label_by text,
  add column if not exists team_label_at timestamptz;

create or replace function public.leads_apply_scores(p_scores jsonb)
returns integer language plpgsql set search_path = public as $$
declare n int;
begin
  update leads l set
    score             = (x ->> 'score')::smallint,
    temperature       = nullif(x ->> 'temperature', ''),
    intent            = nullif(x ->> 'intent', ''),
    score_reasons     = x -> 'reasons',
    score_model       = x ->> 'model',
    buy_probability   = (x ->> 'buy_probability')::real,
    detected_programs = (select array_agg(v) from jsonb_array_elements_text(coalesce(x -> 'detected_programs', '[]')) v),
    program_code      = coalesce(l.program_code, x -> 'detected_programs' ->> 0),
    scored_at         = now()
  from jsonb_array_elements(p_scores) x
  where l.id = (x ->> 'id')::bigint;
  get diagnostics n = row_count;
  return n;
end;
$$;
