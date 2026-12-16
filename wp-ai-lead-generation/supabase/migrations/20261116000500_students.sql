-- Existing users (students) in the dashboard: list them, add one, or import a sheet.
-- Students live in the existing tables: people (one row per person) and
-- enrollments (one row per purchase). Rows added here are tagged
-- source = 'Lead Desk' so they can be told apart from the People sheet import.

alter table public.lead_imports add column if not exists kind text not null default 'leads'
  check (kind in ('leads', 'students'));

-- Course key used to spot "already bought this": program code when known, else the batch text
create or replace function public.student_course_key(p_program_code text, p_batch text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(p_program_code, ''), lower(btrim(coalesce(p_batch, ''))));
$$;

create or replace function public.parse_amount_text(p text)
returns numeric language sql immutable set search_path = public as $$
  select nullif(regexp_replace(coalesce(p, ''), '[^0-9.]', '', 'g'), '')::numeric;
$$;

-- ---------------------------------------------------------------------------
-- List / search students (one row per person, with what they bought)
-- ---------------------------------------------------------------------------
create or replace function public.students_list(p_search text default null, p_program text default null,
                                                p_sort text default 'name', p_limit int default 50, p_offset int default 0)
returns json language sql stable set search_path = public as $$
  with q as (
    select nullif(btrim(coalesce(p_search, '')), '') as s,
           nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as d
  ), base as (
    select p.* from people p, q
    where (q.s is null or p.full_name ilike '%' || q.s || '%' or p.email ilike '%' || q.s || '%'
           or (q.d is not null and length(q.d) >= 4 and p.phone10 like '%' || q.d || '%'))
      and (nullif(p_program, '') is null
           or exists (select 1 from enrollments e where e.phone10 = p.phone10 and e.program_code = p_program))
  ), page as (
    select * from base
    order by case when p_sort = 'newest' then extract(epoch from created_at) end desc nulls last,
             case when p_sort = 'newest' then id end desc,
             full_name nulls last, id
    limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset)
  )
  select json_build_object(
    'total', (select count(*) from base),
    'items', coalesce((select json_agg(row_to_json(x)) from (
      select pg.id, pg.full_name as name, pg.mobile as phone, pg.phone10, pg.email, pg.city, pg.source,
             pg.created_at, e.purchases, e.courses, e.first_purchase, e.last_purchase,
             l.id as lead_id, coalesce(l.manual_temperature, l.temperature) as temperature, l.last_message_at
      from page pg
      left join lateral (
        select count(*) as purchases, min(e.purchase_date) as first_purchase, max(e.purchase_date) as last_purchase,
               left(string_agg(distinct coalesce(pr.program_name, e.batch, e.program_code), ', '), 400) as courses
        from enrollments e
        left join (select distinct on (program_code) program_code, program_name from programs order by program_code, id) pr
               on pr.program_code = e.program_code
        where e.phone10 = pg.phone10
      ) e on true
      left join leads l on l.phone10 = pg.phone10
      order by case when p_sort = 'newest' then extract(epoch from pg.created_at) end desc nulls last,
               case when p_sort = 'newest' then pg.id end desc,
               pg.full_name nulls last, pg.id
    ) x), '[]'::json),
    'totals', json_build_object(
      'students', (select count(*) from people),
      'purchases', (select count(*) from enrollments),
      'added_here', (select count(*) from people where source = 'Lead Desk'),
      'chatted_on_whatsapp', (select count(*) from leads where is_student and wa_id is not null))
  );
$$;

create or replace function public.student_detail(p_id bigint)
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'person', row_to_json(p),
    'purchases', coalesce((select json_agg(json_build_object(
        'program_code', e.program_code, 'program_name', pr.program_name, 'batch', e.batch,
        'purchase_date', e.purchase_date, 'amount_paid_inr', e.amount_paid_inr, 'notes', e.notes)
        order by e.purchase_date desc nulls last, e.id desc)
      from enrollments e
      left join (select distinct on (program_code) program_code, program_name from programs order by program_code, id) pr
             on pr.program_code = e.program_code
      where e.phone10 = p.phone10), '[]'::json),
    'lead', (select json_build_object('id', l.id, 'temperature', coalesce(l.manual_temperature, l.temperature),
                                      'score', l.score, 'intent', l.intent, 'last_message_at', l.last_message_at)
             from leads l where l.phone10 = p.phone10))
  from people p where p.id = p_id;
$$;

-- ---------------------------------------------------------------------------
-- Import students from a sheet. Also used for "add one student" (a 1-row import).
-- rows: [{phone, name, email, city, course, program_code, purchase_date, amount}]
-- ---------------------------------------------------------------------------
create or replace function public.students_import(p_rows jsonb, p_file_name text default null,
                                                  p_imported_by text default null, p_dry_run boolean default true)
returns json language plpgsql set search_path = public as $$
declare v_summary json; v_rows json; v_import_id bigint; v_people int := 0; v_enr int := 0; v_refresh json;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'students_import expects a JSON array'; end if;
  if jsonb_array_length(p_rows) > 20000 then raise exception 'Too many rows (max 20000 per import)'; end if;

  drop table if exists _stu_import;
  create temp table _stu_import on commit drop as
  with r as (
    select ord::int as row_no,
           clean_text(x ->> 'name') as name,
           norm_mobile(x ->> 'phone') as phone,
           lead_phone10(x ->> 'phone') as p10,
           nullif(lower(btrim(x ->> 'email')), '') as email,
           initcap(clean_text(x ->> 'city')) as city,
           clean_text(x ->> 'course') as course,
           coalesce(nullif(btrim(x ->> 'program_code'), ''), program_code_for(x ->> 'course')) as program_code,
           coalesce(parse_sheet_date(x ->> 'purchase_date'), current_date) as purchase_date,
           parse_amount_text(x ->> 'amount') as amount
    from jsonb_array_elements(p_rows) with ordinality as t(x, ord)
  ), k as (
    select r.*, student_course_key(r.program_code, r.course) as course_key,
           row_number() over (partition by r.p10, student_course_key(r.program_code, r.course), r.purchase_date
                              order by r.row_no) as dup_rank,
           row_number() over (partition by r.p10 order by r.row_no) as person_rank
    from r
  )
  select k.*,
         case when k.p10 is null or length(k.p10) < 10 then 'invalid'
              when k.dup_rank > 1 then 'duplicate_in_file'
              when k.course_key = '' and exists (select 1 from people p where p.phone10 = k.p10) then 'already_student'
              when k.course_key <> '' and exists (
                     select 1 from enrollments e where e.phone10 = k.p10
                       and student_course_key(e.program_code, e.batch) = k.course_key
                       and coalesce(e.purchase_date, k.purchase_date) = k.purchase_date) then 'already_enrolled'
              when exists (select 1 from people p where p.phone10 = k.p10) then 'new_course'
              else 'new_student' end as result,
         (select left(string_agg(distinct coalesce(e.batch, e.program_code), ', '), 300)
            from enrollments e where e.phone10 = k.p10) as existing_courses
  from k;

  select json_build_object(
           'total_rows',       count(*),
           'new_students',     count(*) filter (where result = 'new_student' and person_rank = 1),
           'new_courses',      count(*) filter (where result in ('new_student', 'new_course') and course_key <> ''),
           'already_enrolled', count(*) filter (where result in ('already_enrolled', 'already_student')),
           'duplicate_rows',   count(*) filter (where result = 'duplicate_in_file'),
           'invalid_rows',     count(*) filter (where result = 'invalid'))
    into v_summary from _stu_import;

  select coalesce(json_agg(json_build_object('row', row_no, 'name', name, 'phone', phone, 'email', email,
                                             'course', course, 'program_code', program_code,
                                             'purchase_date', purchase_date, 'amount', amount,
                                             'result', result, 'existing_courses', existing_courses)
                           order by row_no), '[]'::json)
    into v_rows from (select * from _stu_import order by row_no limit 1000) x;

  if not p_dry_run then
    insert into lead_imports (kind, file_name, imported_by, total_rows, new_leads, existing_students,
                              already_leads, duplicate_rows, invalid_rows)
    values ('students', p_file_name, p_imported_by, (v_summary ->> 'total_rows')::int,
            (v_summary ->> 'new_students')::int, (v_summary ->> 'new_courses')::int,
            (v_summary ->> 'already_enrolled')::int, (v_summary ->> 'duplicate_rows')::int,
            (v_summary ->> 'invalid_rows')::int)
    returning id into v_import_id;

    -- New people (first row per phone wins)
    insert into people (full_name, mobile, whatsapp_number, email, city, country, language, person_type,
                        source, first_contact_date, notes)
    select name, phone, phone, email, city, coalesce(country_from_mobile(phone), 'India'), 'Hinglish', 'Student',
           'Lead Desk', current_date,
           'Added from Lead Desk by ' || coalesce(p_imported_by, '?') || coalesce(' (' || p_file_name || ')', '')
    from _stu_import where result = 'new_student' and person_rank = 1;
    get diagnostics v_people = row_count;

    -- Fill blanks on existing people (never overwrite what is already there)
    update people p set full_name = coalesce(p.full_name, i.name), email = coalesce(p.email, i.email),
                        city = coalesce(p.city, i.city)
    from (select distinct on (p10) p10, name, email, city from _stu_import
          where result in ('new_course', 'already_enrolled', 'already_student') order by p10, row_no) i
    where p.phone10 = i.p10 and (p.full_name is null or p.email is null or p.city is null);

    -- New purchases
    insert into enrollments (mobile, email, program_code, batch, purchase_date, amount_paid_inr, payment_status, notes)
    select phone, email, program_code, course, purchase_date, amount, 'paid',
           'Added from Lead Desk by ' || coalesce(p_imported_by, '?')
    from _stu_import where result in ('new_student', 'new_course') and course_key <> '';
    get diagnostics v_enr = row_count;

    -- Re-check every lead against the bigger student list (marks them existing / converted)
    v_refresh := leads_refresh();
  end if;

  return json_build_object('dry_run', p_dry_run, 'import_id', v_import_id, 'summary', v_summary, 'rows', v_rows,
                           'people_added', v_people, 'purchases_added', v_enr, 'refresh', v_refresh);
end;
$$;

revoke execute on function public.student_course_key(text, text), public.parse_amount_text(text),
  public.students_list(text, text, text, int, int), public.student_detail(bigint),
  public.students_import(jsonb, text, text, boolean) from public, anon, authenticated;

-- The API login (leadgen_api) may add students and purchases, and fill blank name/email/city.
-- It still cannot delete or truncate anything.
grant insert on public.people, public.enrollments to leadgen_api;
grant update (full_name, email, city) on public.people to leadgen_api;
grant usage, select on sequence public.people_id_seq, public.enrollments_id_seq to leadgen_api;
grant execute on function public.student_course_key(text, text), public.parse_amount_text(text),
  public.students_list(text, text, text, int, int), public.student_detail(bigint),
  public.students_import(jsonb, text, text, boolean), public.parse_sheet_date(text), public.country_from_mobile(text)
  to leadgen_api, service_role;
