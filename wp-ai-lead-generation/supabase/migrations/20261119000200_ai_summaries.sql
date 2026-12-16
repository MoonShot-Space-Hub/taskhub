-- AI chat summaries: Claude reads each chat and stores a structured note for the team
-- (what they want, how ready they are, objections, program, next step). Runs on the server:
-- every minute pg_cron calls the API's /api/cron/ai-summaries while there are chats with new
-- messages since their last summary. Same secret as the WATI fetch job.

alter table public.leads
  add column if not exists ai_summary jsonb,
  add column if not exists ai_summary_at timestamptz,
  add column if not exists ai_model text;

create index if not exists leads_ai_pending_idx on public.leads (last_message_at desc)
  where message_count > 0;

insert into private.job_settings (name, value) values
  ('ai_summary_url', 'https://wp-ai-lead-generation.vercel.app/api/cron/ai-summaries')
on conflict (name) do nothing;

create or replace function public.ai_summary_tick()
returns bigint language plpgsql set search_path = public as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.leads
                 where message_count > 0 and last_message_at is not null
                   and (ai_summary_at is null or last_message_at > ai_summary_at)) then
    return null;                                    -- nothing new to read: no request sent
  end if;
  select value into v_url from private.job_settings where name = 'ai_summary_url';
  select value into v_secret from private.job_settings where name = 'backfill_cron_secret';
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 110000);
end;
$$;
revoke execute on function public.ai_summary_tick() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'ai-summaries';
select cron.schedule('ai-summaries', '* * * * *', 'select public.ai_summary_tick()');
