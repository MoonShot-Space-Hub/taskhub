-- Lead generation system for the WhatsApp AI team.
-- Additive only: creates new tables/functions, never changes the bot's tables
-- (mkv_users, mkv_messages, mkv_requests, people, enrollments, programs).
--
-- Access: only the backend (postgres / service_role) can use these objects.
-- RLS is on with no policies, and anon/authenticated get no grants.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.lead_imports (
  id                bigserial primary key,
  file_name         text,
  imported_by       text,
  total_rows        int not null default 0,
  new_leads         int not null default 0,
  existing_students int not null default 0,
  already_leads     int not null default 0,
  duplicate_rows    int not null default 0,
  invalid_rows      int not null default 0,
  created_at        timestamptz not null default now()
);

create table if not exists public.leads (
  id                 bigserial primary key,
  phone10            text not null unique check (phone10 ~ '^\d{10}$'),
  phone              text,
  wa_id              text references public.mkv_users (wa_id) on delete set null,
  name               text,
  email              text,
  email_lc           text generated always as (lower(btrim(coalesce(email, '')))) stored,
  city               text,
  course_interest    text,                       -- as written by the lead / sheet
  program_code       text,                       -- normalised program (programs.program_code)
  detected_programs  text[],                     -- programs the NLP found in the chat
  source             text not null default 'whatsapp' check (source in ('whatsapp', 'import', 'manual')),
  source_detail      text,                       -- import file name, campaign ...
  import_id          bigint references public.lead_imports (id) on delete set null,
  is_student         boolean not null default false,
  student_courses    text,
  status             text not null default 'new'
                       check (status in ('new', 'contacted', 'qualified', 'converted', 'lost')),
  temperature        text check (temperature in ('hot', 'warm', 'cold')),   -- model output
  score              smallint check (score between 0 and 100),
  score_reasons      jsonb,
  score_model        text,
  scored_at          timestamptz,
  manual_temperature text check (manual_temperature in ('hot', 'warm', 'cold')), -- team override + training label
  bot_temperature    text,                       -- what the WhatsApp AI agent said (mkv_users.lead_temperature)
  message_count      int not null default 0,
  last_message_at    timestamptz,
  notes              text,
  assigned_to        text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists leads_temperature_idx on public.leads (temperature);
create index if not exists leads_status_idx      on public.leads (status);
create index if not exists leads_source_idx      on public.leads (source);
create index if not exists leads_program_idx     on public.leads (program_code);
create index if not exists leads_created_idx     on public.leads (created_at desc);
create index if not exists leads_wa_id_idx       on public.leads (wa_id);
create index if not exists leads_email_idx       on public.leads (email_lc);

alter table public.leads        enable row level security;
alter table public.lead_imports enable row level security;
revoke all on public.leads, public.lead_imports from anon, authenticated;
revoke all on sequence public.leads_id_seq, public.lead_imports_id_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.lead_phone10(p text)
returns text language sql immutable set search_path = public as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '');
$$;

-- Courses a phone/email has bought, as readable names.
create or replace function public.lead_student_courses(p_phone10 text, p_email_lc text)
returns text language sql stable set search_path = public as $$
  select left(string_agg(distinct coalesce(nullif(pr.program_name, ''), e.batch, e.program_code), ', '), 300)
  from enrollments e
  left join (select distinct on (program_code) program_code, program_name from programs order by program_code, id) pr
         on pr.program_code = e.program_code
  where (p_phone10 is not null and e.phone10 = p_phone10)
     or (coalesce(p_email_lc, '') <> '' and e.email_lc = p_email_lc);
$$;

create or replace function public.lead_is_student(p_phone10 text, p_email_lc text)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from enrollments e where p_phone10 is not null and e.phone10 = p_phone10)
      or exists (select 1 from people p where p_phone10 is not null and p.phone10 = p_phone10)
      or (coalesce(p_email_lc, '') <> '' and (
            exists (select 1 from enrollments e where e.email_lc = p_email_lc)
         or exists (select 1 from people p where p.email_lc = p_email_lc)));
$$;

-- ---------------------------------------------------------------------------
-- 3. Sync WhatsApp bot users into leads + refresh student status
-- ---------------------------------------------------------------------------
create or replace function public.leads_refresh()
returns json language plpgsql set search_path = public as $$
declare v_new int := 0; v_upd int := 0; v_students int := 0; v_converted int := 0;
begin
  with u as (
    select distinct on (lead_phone10(wa_id))
           wa_id, lead_phone10(wa_id) as p10, name, message_count, first_seen, last_seen,
           lead_temperature, recommended_program
    from mkv_users
    where length(regexp_replace(wa_id, '\D', '', 'g')) >= 10
    order by lead_phone10(wa_id), last_seen desc nulls last
  ), up as (
    insert into leads as l (phone10, phone, wa_id, name, source, message_count, last_message_at,
                            bot_temperature, course_interest, program_code, created_at)
    select p10, '+' || regexp_replace(wa_id, '\D', '', 'g'), wa_id, nullif(btrim(name), ''), 'whatsapp',
           coalesce(message_count, 0), last_seen, lead_temperature, nullif(btrim(recommended_program), ''),
           program_code_for(recommended_program), coalesce(first_seen, now())
    from u
    on conflict (phone10) do update set
      wa_id           = coalesce(l.wa_id, excluded.wa_id),
      name            = coalesce(l.name, excluded.name),
      message_count   = excluded.message_count,
      last_message_at = excluded.last_message_at,
      bot_temperature = excluded.bot_temperature,
      course_interest = coalesce(l.course_interest, excluded.course_interest),
      program_code    = coalesce(l.program_code, excluded.program_code),
      updated_at      = now()
    where l.wa_id is null
       or l.message_count   is distinct from excluded.message_count
       or l.last_message_at is distinct from excluded.last_message_at
       or l.bot_temperature is distinct from excluded.bot_temperature
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into v_new, v_upd from up;

  -- Student check for every lead (someone may have enrolled since last run)
  with s as (
    select id, lead_is_student(phone10, email_lc) as st, lead_student_courses(phone10, email_lc) as courses
    from leads
  )
  update leads l set is_student = s.st, student_courses = s.courses, updated_at = now()
  from s
  where s.id = l.id and (l.is_student is distinct from s.st or l.student_courses is distinct from s.courses);
  get diagnostics v_students = row_count;

  -- A lead that bought a course after we first saw them = converted
  update leads l set status = 'converted', updated_at = now()
  where l.status <> 'converted'
    and exists (select 1 from enrollments e
                where (e.phone10 = l.phone10 or (l.email_lc <> '' and e.email_lc = l.email_lc))
                  and e.purchase_date >= l.created_at::date);
  get diagnostics v_converted = row_count;

  return json_build_object('new_leads', v_new, 'updated_leads', v_upd,
                           'student_status_changed', v_students, 'marked_converted', v_converted);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Import leads from a sheet (JSON array of {phone, name, email, city, course, notes})
--    p_dry_run = true  -> classify only (preview), nothing is written
--    p_dry_run = false -> write leads + an import log row
-- ---------------------------------------------------------------------------
create or replace function public.leads_import(p_rows jsonb, p_file_name text default null,
                                               p_imported_by text default null, p_dry_run boolean default true)
returns json language plpgsql set search_path = public as $$
declare v_import_id bigint; v_summary json; v_rows json;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'leads_import expects a JSON array';
  end if;
  if jsonb_array_length(p_rows) > 20000 then
    raise exception 'Too many rows (max 20000 per import)';
  end if;

  drop table if exists _lead_import;
  create temp table _lead_import on commit drop as
  with r as (
    select ord::int as row_no,
           clean_text(x ->> 'name') as name,
           norm_mobile(x ->> 'phone') as phone,
           lead_phone10(x ->> 'phone') as p10,
           nullif(lower(btrim(x ->> 'email')), '') as email,
           initcap(clean_text(x ->> 'city')) as city,
           clean_text(x ->> 'course') as course,
           clean_text(x ->> 'notes') as notes
    from jsonb_array_elements(p_rows) with ordinality as t(x, ord)
  ), d as (
    select r.*, row_number() over (partition by p10 order by row_no) as dup_rank from r
  )
  select d.*, program_code_for(d.course) as program_code,
         case when d.p10 is null or length(d.p10) < 10 then 'invalid'
              when d.dup_rank > 1                      then 'duplicate_in_file'
              when lead_is_student(d.p10, d.email)     then 'existing_student'
              when exists (select 1 from leads l where l.phone10 = d.p10) then 'already_lead'
              else 'new_lead' end as result
  from d;

  alter table _lead_import add column student_courses text;
  update _lead_import set student_courses = lead_student_courses(p10, email) where result = 'existing_student';

  select json_build_object(
           'total_rows',        count(*),
           'new_leads',         count(*) filter (where result = 'new_lead'),
           'existing_students', count(*) filter (where result = 'existing_student'),
           'already_leads',     count(*) filter (where result = 'already_lead'),
           'duplicate_rows',    count(*) filter (where result = 'duplicate_in_file'),
           'invalid_rows',      count(*) filter (where result = 'invalid'))
    into v_summary from _lead_import;

  select coalesce(json_agg(json_build_object('row', row_no, 'name', name, 'phone', phone, 'email', email,
                                             'course', course, 'program_code', program_code,
                                             'result', result, 'student_courses', student_courses)
                           order by row_no), '[]'::json)
    into v_rows from (select * from _lead_import order by row_no limit 1000) x;

  if not p_dry_run then
    insert into lead_imports (file_name, imported_by, total_rows, new_leads, existing_students,
                              already_leads, duplicate_rows, invalid_rows)
    values (p_file_name, p_imported_by, (v_summary ->> 'total_rows')::int, (v_summary ->> 'new_leads')::int,
            (v_summary ->> 'existing_students')::int, (v_summary ->> 'already_leads')::int,
            (v_summary ->> 'duplicate_rows')::int, (v_summary ->> 'invalid_rows')::int)
    returning id into v_import_id;

    insert into leads as l (phone10, phone, name, email, city, course_interest, program_code, notes,
                            source, source_detail, import_id, is_student, student_courses)
    select p10, phone, name, email, city, course, program_code, notes,
           'import', p_file_name, v_import_id, result = 'existing_student', student_courses
    from _lead_import
    where result in ('new_lead', 'existing_student', 'already_lead')
    on conflict (phone10) do update set
      name            = coalesce(l.name, excluded.name),
      email           = coalesce(l.email, excluded.email),
      city            = coalesce(l.city, excluded.city),
      course_interest = coalesce(excluded.course_interest, l.course_interest),
      program_code    = coalesce(excluded.program_code, l.program_code),
      notes           = case when excluded.notes is null then l.notes else concat_ws(E'\n', l.notes, excluded.notes) end,
      is_student      = l.is_student or excluded.is_student,
      student_courses = coalesce(excluded.student_courses, l.student_courses),
      updated_at      = now();
  end if;

  return json_build_object('dry_run', p_dry_run, 'import_id', v_import_id, 'summary', v_summary, 'rows', v_rows);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Write model scores back (JSON array of {id, score, temperature, reasons, model, detected_programs})
-- ---------------------------------------------------------------------------
create or replace function public.leads_apply_scores(p_scores jsonb)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  update leads l set
    score             = (x ->> 'score')::smallint,
    temperature       = nullif(x ->> 'temperature', ''),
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

-- ---------------------------------------------------------------------------
-- 6. Dashboard numbers
-- ---------------------------------------------------------------------------
create or replace function public.lead_dashboard_stats()
returns json language sql stable set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select json_build_object(
    'bot_users',          (select count(*) from mkv_users),
    'bot_users_7d',       (select count(*) from mkv_users where last_seen > now() - interval '7 days'),
    'enrolled_students',  (select count(distinct phone10) from enrollments where phone10 <> ''),
    'enrollments',        (select count(*) from enrollments),
    'leads_total',        (select count(*) from leads),
    'leads_prospects',    (select count(*) from leads where not is_student),
    'leads_students',     (select count(*) from leads where is_student),
    'leads_new_7d',       (select count(*) from leads where created_at > now() - interval '7 days'),
    'converted',          (select count(*) from leads where status = 'converted'),
    'last_scored_at',     (select max(scored_at) from leads),
    'by_temperature',     (select coalesce(json_object_agg(t, n), '{}') from (
                             select coalesce(manual_temperature, temperature, 'unscored') t, count(*) n
                             from leads where not is_student and status not in ('converted', 'lost') group by 1) x),
    'by_status',          (select coalesce(json_object_agg(status, n), '{}') from (
                             select status, count(*) n from leads group by 1) x),
    'by_source',          (select coalesce(json_object_agg(source, n), '{}') from (
                             select source, count(*) n from leads group by 1) x),
    'leads_by_program',   (select coalesce(json_agg(json_build_object('program', program, 'hot', hot, 'warm', warm, 'cold', cold, 'unscored', unscored)
                                                    order by hot + warm + cold + unscored desc), '[]') from (
                             select coalesce(program_code, 'Not stated') program,
                                    count(*) filter (where coalesce(manual_temperature, temperature) = 'hot')  hot,
                                    count(*) filter (where coalesce(manual_temperature, temperature) = 'warm') warm,
                                    count(*) filter (where coalesce(manual_temperature, temperature) = 'cold') cold,
                                    count(*) filter (where coalesce(manual_temperature, temperature) is null)  unscored
                             from leads where not is_student group by 1
                             order by count(*) desc limit 10) x),
    'students_by_program',(select coalesce(json_agg(json_build_object('program', program, 'people', n) order by n desc), '[]') from (
                             select coalesce(pr.program_name, e.program_code) program, count(distinct e.phone10) n
                             from enrollments e
                             join (select distinct on (program_code) program_code, program_name from programs order by program_code, id) pr
                               on pr.program_code = e.program_code
                             group by 1 order by 2 desc limit 10) x),
    'daily_new_leads',    (select coalesce(json_agg(json_build_object('day', day, 'whatsapp', wa, 'import', imp) order by day), '[]') from (
                             select g.day::date as day,
                                    count(l.id) filter (where l.source = 'whatsapp') wa,
                                    count(l.id) filter (where l.source <> 'whatsapp') imp
                             from today, generate_series(today.d - 29, today.d, interval '1 day') g(day)
                             left join leads l on (l.created_at at time zone 'Asia/Kolkata')::date = g.day::date
                             group by g.day) x)
  );
$$;

-- No API access to any of the new functions
revoke execute on function public.lead_phone10(text), public.lead_student_courses(text, text),
  public.lead_is_student(text, text), public.leads_refresh(), public.leads_import(jsonb, text, text, boolean),
  public.leads_apply_scores(jsonb), public.lead_dashboard_stats()
  from public, anon, authenticated;
grant execute on function public.lead_phone10(text), public.lead_student_courses(text, text),
  public.lead_is_student(text, text), public.leads_refresh(), public.leads_import(jsonb, text, text, boolean),
  public.leads_apply_scores(jsonb), public.lead_dashboard_stats()
  to service_role;
grant all on public.leads, public.lead_imports to service_role;
grant all on sequence public.leads_id_seq, public.lead_imports_id_seq to service_role;
