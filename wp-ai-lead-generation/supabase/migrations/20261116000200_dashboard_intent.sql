-- Dashboard: count support/refund/complaint chats separately instead of as cold leads.
create or replace function public.lead_dashboard_stats()
returns json language sql stable set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  prospects as (
    select * from leads
    where not is_student and status not in ('converted', 'lost')
      and coalesce(intent, 'sales') not in ('support', 'refund', 'complaint')
  )
  select json_build_object(
    'bot_users',          (select count(*) from mkv_users),
    'bot_users_7d',       (select count(*) from mkv_users where last_seen > now() - interval '7 days'),
    'enrolled_students',  (select count(distinct phone10) from enrollments where phone10 <> ''),
    'enrollments',        (select count(*) from enrollments),
    'leads_total',        (select count(*) from leads),
    'leads_prospects',    (select count(*) from prospects),
    'leads_students',     (select count(*) from leads where is_student),
    'leads_new_7d',       (select count(*) from leads where created_at > now() - interval '7 days'),
    'converted',          (select count(*) from leads where status = 'converted'),
    'last_scored_at',     (select max(scored_at) from leads),
    'by_temperature',     (select coalesce(json_object_agg(t, n), '{}') from (
                             select coalesce(manual_temperature, temperature, 'unscored') t, count(*) n
                             from prospects group by 1) x),
    'by_intent',          (select coalesce(json_object_agg(i, n), '{}') from (
                             select coalesce(intent, 'not scored') i, count(*) n from leads group by 1) x),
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
                             from prospects group by 1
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
revoke execute on function public.lead_dashboard_stats() from public, anon, authenticated;
grant execute on function public.lead_dashboard_stats() to service_role;
