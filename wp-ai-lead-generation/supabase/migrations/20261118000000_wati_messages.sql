-- WhatsApp messages received straight from WATI (webhook -> API -> this table).
-- Leads no longer depend on n8n: if n8n is down, WATI still delivers every message here,
-- and the every-minute sync turns new numbers into leads. n8n keeps replying as before.

create table if not exists public.wati_messages (
  id           bigint generated always as identity primary key,
  wati_id      text unique,                 -- WATI message id: retries of the same message are ignored
  event_type   text not null,
  wa_digits    text not null check (wa_digits ~ '^\d{10,15}$'),
  phone10      text not null check (phone10 ~ '^\d{10}$'),
  direction    text not null check (direction in ('in', 'out')),
  msg_type     text,
  content      text,
  sender_name  text,
  created_at   timestamptz not null,        -- when WhatsApp says it was sent
  received_at  timestamptz not null default now(),
  raw          jsonb not null
);
create index if not exists wati_messages_phone_idx on public.wati_messages (phone10, created_at);

alter table public.wati_messages enable row level security;
revoke all on public.wati_messages from anon, authenticated;
grant all on public.wati_messages to service_role;
grant select, insert on public.wati_messages to leadgen_api;

-- Sync: bot users (n8n) AND numbers seen by the WATI webhook become leads.
-- Message counts / last message take whichever source saw more / later.
create or replace function public.leads_refresh()
returns json language plpgsql set search_path = public as $$
declare v_new int := 0; v_upd int := 0; v_students int := 0; v_converted int := 0;
begin
  with mk as (
    select distinct on (lead_phone10(wa_id))
           wa_id, lead_phone10(wa_id) as p10, regexp_replace(wa_id, '\D', '', 'g') as digits, name,
           message_count, first_seen, last_seen, lead_temperature, recommended_program
    from mkv_users
    where length(regexp_replace(wa_id, '\D', '', 'g')) >= 10
    order by lead_phone10(wa_id), last_seen desc nulls last
  ), wt as (
    select phone10 as p10,
           (array_agg(wa_digits order by created_at desc))[1] as digits,
           (array_agg(nullif(btrim(sender_name), '') order by created_at desc)
              filter (where direction = 'in' and nullif(btrim(sender_name), '') is not null))[1] as name,
           count(*)::int as message_count, min(created_at) as first_seen, max(created_at) as last_seen
    from wati_messages
    group by phone10
  ), u as (
    select coalesce(mk.p10, wt.p10) as p10, mk.wa_id, coalesce(mk.digits, wt.digits) as digits,
           coalesce(nullif(btrim(mk.name), ''), wt.name) as name,
           greatest(mk.message_count, wt.message_count) as message_count,
           least(mk.first_seen, wt.first_seen) as first_seen,
           greatest(mk.last_seen, wt.last_seen) as last_seen,
           mk.lead_temperature, mk.recommended_program
    from mk full join wt on wt.p10 = mk.p10
  ), up as (
    insert into leads as l (phone10, phone, wa_id, name, source, message_count, last_message_at,
                            bot_temperature, course_interest, program_code, created_at)
    select p10, '+' || digits, wa_id, name, 'whatsapp',
           coalesce(message_count, 0), last_seen, lead_temperature, nullif(btrim(recommended_program), ''),
           program_code_for(recommended_program), coalesce(first_seen, now())
    from u
    on conflict (phone10) do update set
      wa_id           = coalesce(l.wa_id, excluded.wa_id),
      name            = coalesce(l.name, excluded.name),
      message_count   = excluded.message_count,
      last_message_at = excluded.last_message_at,
      bot_temperature = coalesce(excluded.bot_temperature, l.bot_temperature),
      course_interest = coalesce(l.course_interest, excluded.course_interest),
      program_code    = coalesce(l.program_code, excluded.program_code),
      updated_at      = now()
    where (l.wa_id is null and excluded.wa_id is not null)
       or l.message_count   is distinct from excluded.message_count
       or l.last_message_at is distinct from excluded.last_message_at
       or (excluded.bot_temperature is not null and l.bot_temperature is distinct from excluded.bot_temperature)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into v_new, v_upd from up;

  -- Student check for every lead (someone may have enrolled since last run), in one pass
  with keys as (
    select l.id, e.id as eid from leads l join enrollments e on e.phone10 = l.phone10
    where l.phone10 is not null
    union
    select l.id, e.id from leads l join enrollments e on e.email_lc = l.email_lc
    where coalesce(l.email_lc, '') <> ''
  ), pr as (
    select distinct on (program_code) program_code, program_name from programs order by program_code, id
  ), c as (
    select k.id,
           left(string_agg(distinct coalesce(nullif(pr.program_name, ''), e.batch, e.program_code), ', '), 300) as courses
    from keys k join enrollments e on e.id = k.eid
    left join pr on pr.program_code = e.program_code
    group by k.id
  ), s as (
    select l.id,
           (c.id is not null
            or exists (select 1 from people p where l.phone10 is not null and p.phone10 = l.phone10)
            or (coalesce(l.email_lc, '') <> '' and exists (select 1 from people p where p.email_lc = l.email_lc))) as st,
           c.courses
    from leads l left join c on c.id = l.id
  )
  update leads l set is_student = s.st, student_courses = s.courses, updated_at = now()
  from s
  where s.id = l.id and (l.is_student is distinct from s.st or l.student_courses is distinct from s.courses);
  get diagnostics v_students = row_count;

  -- A lead that bought a course after we first saw them = converted
  update leads l set status = 'converted', updated_at = now()
  where l.status <> 'converted'
    and (exists (select 1 from enrollments e
                 where e.phone10 = l.phone10 and e.purchase_date >= l.created_at::date)
         or (coalesce(l.email_lc, '') <> ''
             and exists (select 1 from enrollments e
                         where e.email_lc = l.email_lc and e.purchase_date >= l.created_at::date)));
  get diagnostics v_converted = row_count;

  return json_build_object('new_leads', v_new, 'updated_leads', v_upd,
                           'student_status_changed', v_students, 'marked_converted', v_converted);
end;
$$;
