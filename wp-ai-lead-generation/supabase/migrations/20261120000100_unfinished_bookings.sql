-- Unfinished WhatsApp bookings go on the Calls page too.
-- Someone who taps "Book a call" but stops answering (or gives up after two wrong answers) still
-- asked for a call. Every 5 minutes pg_cron closes booking chats idle for 30+ minutes and puts each
-- unfinished one on the Calls page, marked unfinished, with whatever they had answered.
-- Not added: chats they cancelled (STOP) and chats where our first message never reached them.

create or replace function public.call_bot_sweep()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        record;
  v_call   bigint;
  v_team   text;
  v_reason text;
  v_pref   text;
  v_stop   text;
  v_book   jsonb;
  v_n      integer := 0;
begin
  update public.call_booking_sessions set status = 'expired', updated_at = now()
   where status = 'active' and updated_at < now() - interval '30 minutes';

  for s in
    select * from public.call_booking_sessions
     where status in ('expired', 'abandoned') and call_id is null
       and started_at >= timestamptz '2026-11-20 07:00+00'      -- go-live: skip earlier test chats
       and not (status = 'abandoned' and retries = 0 and answers = '{}'::jsonb)   -- first message never sent
     order by id
     for update skip locked
  loop
    v_stop := case s.step
                when 'name' then 'their name'
                when 'topic' then 'what the call is about'
                when 'program' then 'which program'
                when 'occupation' then 'what they do'
                when 'work' then 'their job / studies'
                when 'experience' then 'their trading experience'
                when 'day' then 'which day'
                when 'time' then 'what time'
                else s.step end;
    v_team := case when coalesce(s.answers->>'topic', 'New course / program') = 'New course / program'
                   then 'Sales' else 'Support' end;
    v_reason := coalesce(s.answers->>'topic', 'Asked for a call')
                || coalesce(' – ' || (s.answers->>'program'), '')
                || ' (WhatsApp booking not finished – stopped at ' || v_stop || ')';
    v_pref := nullif(concat_ws(', ', split_part(s.answers->>'day', ' (', 1), s.answers->>'time'), '');
    v_book := (s.answers - '_days') || jsonb_build_object('unfinished', true, 'stopped_at', s.step);

    update public.lead_calls c set
           sources = case when ('flow:' || s.id) = any(c.sources) then c.sources else c.sources || ('flow:' || s.id) end,
           request_count = c.request_count + 1,
           last_requested_at = greatest(c.last_requested_at, s.started_at),
           name = coalesce(c.name, s.answers->>'name'),
           team = case when c.team = 'Sales' or v_team = 'Sales' then 'Sales' else v_team end,
           reason = coalesce(c.reason, v_reason),
           preferred_time = coalesce(c.preferred_time, v_pref),
           booking = coalesce(c.booking, v_book),
           updated_at = now()
     where c.phone10 = s.phone10 and c.status in ('pending', 'scheduled', 'no_answer')
     returning c.id into v_call;

    if v_call is null then
      insert into public.lead_calls (phone10, lead_id, name, team, reason, preferred_time,
                                     first_requested_at, last_requested_at, sources, booking)
      values (s.phone10, (select l.id from public.leads l where l.phone10 = s.phone10 limit 1),
              s.answers->>'name', v_team, v_reason, v_pref, s.started_at, s.started_at,
              array['flow:' || s.id], v_book)
      returning id into v_call;
    end if;

    update public.call_booking_sessions set call_id = v_call where id = s.id;
    v_n := v_n + 1;
    v_call := null;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.call_bot_sweep() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'call-bot-sweep';
select cron.schedule('call-bot-sweep', '*/5 * * * *', 'select public.call_bot_sweep()');
