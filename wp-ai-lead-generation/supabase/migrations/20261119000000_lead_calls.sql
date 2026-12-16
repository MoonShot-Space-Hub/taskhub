-- Calls page: one to-do list of everyone who asked for a call.
-- Sources: call bookings made with the old WhatsApp AI bot (mkv_requests type 'callback') and
-- WhatsApp chats where the person asked for a call ("call me", "pl call me" - the scoring's
-- callback_request signal). One open call per person: repeat requests are merged into it.

create table if not exists public.lead_calls (
  id                  bigint generated always as identity primary key,
  phone10             text not null check (phone10 ~ '^\d{10}$'),
  lead_id             bigint references public.leads (id) on delete set null,
  name                text,
  team                text not null default 'Sales',        -- Sales | Support | ...
  reason              text,                                  -- what they asked / wrote
  preferred_time      text,                                  -- slot chosen with the bot, if any
  first_requested_at  timestamptz not null,
  last_requested_at   timestamptz not null,
  request_count       int not null default 1,
  sources             text[] not null default '{}',          -- 'bot:<mkv_requests.id>', 'chat:<leads.id>'
  status              text not null default 'pending'
                      check (status in ('pending', 'scheduled', 'no_answer', 'done', 'not_needed')),
  scheduled_for       timestamptz,
  assigned_to         text,
  notes               text,
  updated_by          text,
  updated_at          timestamptz not null default now(),
  created_at          timestamptz not null default now()
);
create unique index if not exists lead_calls_one_open on public.lead_calls (phone10)
  where status in ('pending', 'scheduled', 'no_answer');
create index if not exists lead_calls_sources_idx on public.lead_calls using gin (sources);
create index if not exists lead_calls_status_idx on public.lead_calls (status, last_requested_at desc);

alter table public.lead_calls enable row level security;
revoke all on public.lead_calls from anon, authenticated;
grant all on public.lead_calls to service_role;
grant select, insert, update on public.lead_calls to leadgen_api;

create or replace function public.calls_refresh()
returns json language plpgsql set search_path = public as $$
declare r record; v_new int := 0; v_merged int := 0;
begin
  for r in
    with req as (
      select 'bot:' || q.id as ref, lead_phone10(q.wa_id) as p10, nullif(btrim(q.name), '') as name,
             coalesce(nullif(btrim(q.team), ''), case when q.request_type = 'support' then 'Support' else 'Sales' end) as team,
             nullif(btrim(q.question), '') as reason,
             nullif(btrim(concat_ws(' ', q.booking_date, q.booking_slot)), '') as pref,
             q.created_at as at
      from mkv_requests q
      where q.type = 'callback' and lead_phone10(q.wa_id) ~ '^\d{10}$'
      union all
      select 'chat:' || l.id, l.phone10, l.name,
             case when coalesce(l.intent, 'other') in ('support', 'refund', 'complaint') then 'Support' else 'Sales' end,
             (select e ->> 'evidence' from jsonb_array_elements(l.score_reasons) e
              where e ->> 'signal' = 'callback_request' limit 1),
             null, coalesce(l.last_message_at, l.created_at)
      from leads l
      where l.score_reasons @> '[{"signal": "callback_request"}]'
    )
    select * from req
    where not exists (select 1 from lead_calls c where c.sources @> array[req.ref])
    order by at
  loop
    update lead_calls c set
      sources           = c.sources || r.ref,
      request_count     = c.request_count + 1,
      last_requested_at = greatest(c.last_requested_at, r.at),
      name              = coalesce(c.name, r.name),
      reason            = coalesce(r.reason, c.reason),
      preferred_time    = coalesce(r.pref, c.preferred_time),
      team              = case when c.team = 'Sales' or r.team = 'Sales' then 'Sales' else c.team end,
      updated_at        = now()
    where c.phone10 = r.p10 and c.status in ('pending', 'scheduled', 'no_answer');
    if found then
      v_merged := v_merged + 1;
    else
      insert into lead_calls (phone10, lead_id, name, team, reason, preferred_time,
                              first_requested_at, last_requested_at, sources)
      values (r.p10, (select id from leads where phone10 = r.p10), r.name, r.team, r.reason, r.pref,
              r.at, r.at, array[r.ref]);
      v_new := v_new + 1;
    end if;
  end loop;

  -- Link calls to leads that were added later
  update lead_calls c set lead_id = l.id from leads l
  where c.lead_id is null and l.phone10 = c.phone10;

  return json_build_object('new_calls', v_new, 'merged_requests', v_merged);
end;
$$;

revoke execute on function public.calls_refresh() from public, anon, authenticated;
grant execute on function public.calls_refresh() to service_role, leadgen_api;

-- Fill the list once now (the API refreshes it after every scoring run)
select public.calls_refresh();
