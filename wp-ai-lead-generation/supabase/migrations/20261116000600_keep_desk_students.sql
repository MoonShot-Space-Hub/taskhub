-- The People-sheet import used to TRUNCATE people and enrollments and rebuild them
-- from raw_people_sheet. That would delete students added from the Lead Desk
-- dashboard. Now it only replaces rows that came from the sheet and keeps:
--   * people with source = 'Lead Desk'
--   * enrollments whose notes start with 'Added from Lead Desk'
-- Sheet rows that duplicate a kept student/purchase are skipped (the sheet only
-- fills in blank name/email/city on the kept person).
create or replace function public.import_people_sheet()
returns json language plpgsql security definer set search_path = public as $$
declare v_raw int; v_people int; v_enr int; v_linked int; v_kept_people int; v_kept_enr int; v_filled int;
begin
  select count(*) into v_raw from raw_people_sheet where coalesce(btrim(mobile), '') <> '';
  if v_raw = 0 then raise exception 'raw_people_sheet is empty – import the sheet first'; end if;

  -- Remove only what the previous sheet import created
  delete from enrollments where coalesce(notes, '') not like 'Added from Lead Desk%';
  delete from people where source is distinct from 'Lead Desk';
  select count(*) into v_kept_people from people;
  select count(*) into v_kept_enr from enrollments;

  create temp table _sheet on commit drop as
  select r.*, right(regexp_replace(coalesce(r.mobile, ''), '\D', '', 'g'), 10) as p10
  from (select clean_text(full_name) as full_name, norm_mobile(mobile) as mobile, lower(btrim(email)) as email,
               initcap(clean_text(city)) as city, clean_text(state) as state, clean_text(source) as source,
               parse_sheet_date(first_contact_date) as d, clean_text(person_type) as person_type,
               clean_text(language) as language, row_number() over () as rn
        from raw_people_sheet where coalesce(btrim(mobile), '') <> '') r;

  -- Every sheet row is one purchase, unless the dashboard already recorded the same one
  insert into enrollments (mobile, email, program_code, batch, purchase_date, notes)
  select s.mobile, s.email, program_code_for(s.source), s.source, s.d, 'Imported from People sheet'
  from _sheet s
  where not exists (
    select 1 from enrollments e
    where e.phone10 = s.p10
      and student_course_key(e.program_code, e.batch) = student_course_key(program_code_for(s.source), s.source)
      and e.purchase_date is not distinct from s.d);
  get diagnostics v_enr = row_count;

  -- One person per phone; people already added from the dashboard are kept as they are
  insert into people (full_name, mobile, email, city, state, country, language, person_type, source, first_contact_date, notes)
  select distinct on (p10)
         full_name, mobile, email, city, state, coalesce(country_from_mobile(mobile), 'India'), coalesce(language, 'Hinglish'),
         coalesce(person_type, 'Student'),
         first_value(source) over (partition by p10 order by d nulls last, rn) as first_source,
         min(d) over (partition by p10) as first_date,
         count(*) over (partition by p10) || ' purchase(s) in imported data'
  from _sheet s
  where not exists (select 1 from people p where p.phone10 = s.p10)
  order by p10, d desc nulls last, rn;              -- newest row's name/email/city wins
  get diagnostics v_people = row_count;

  -- Fill blanks on dashboard-added people from the sheet (never overwrite)
  update people p set full_name = coalesce(p.full_name, s.full_name), email = coalesce(p.email, s.email),
                      city = coalesce(p.city, s.city)
  from (select distinct on (p10) p10, full_name, email, city from _sheet order by p10, d desc nulls last, rn) s
  where p.source = 'Lead Desk' and p.phone10 = s.p10 and (p.full_name is null or p.email is null or p.city is null);
  get diagnostics v_filled = row_count;

  select count(*) into v_linked from enrollments where program_code is not null;
  return json_build_object('sheet_rows', v_raw, 'people', v_people, 'enrollments', v_enr, 'linked_to_program', v_linked,
                           'kept_dashboard_people', v_kept_people, 'kept_dashboard_enrollments', v_kept_enr,
                           'dashboard_people_filled_in', v_filled);
end; $$;

revoke execute on function public.import_people_sheet() from public, anon, authenticated;
grant execute on function public.import_people_sheet() to service_role;
