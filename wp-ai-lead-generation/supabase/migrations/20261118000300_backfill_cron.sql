-- Run "Fetch past chats from WATI" on the server, without a browser tab.
-- Every 30 s pg_cron checks for an active run and, if there is one, calls the API's
-- /api/cron/wati-backfill (pg_net). The API checks the call with a secret kept only in
-- the database, so nothing has to be added to Vercel. The API's lease lock means a call
-- never overlaps one still running (the dashboard's own loop can run alongside safely).

create extension if not exists pg_net;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.job_settings (
  name  text primary key,
  value text not null
);
revoke all on private.job_settings from public, anon, authenticated;

insert into private.job_settings (name, value) values
  ('backfill_cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('backfill_cron_url', 'https://wp-ai-lead-generation.vercel.app/api/cron/wati-backfill')
on conflict (name) do nothing;

-- The API may read only the secret it needs to check
grant usage on schema private to leadgen_api;
grant select (name, value) on private.job_settings to leadgen_api;

create or replace function public.wati_backfill_tick()
returns bigint language plpgsql set search_path = public as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.wati_backfill_runs where status in ('listing', 'fetching')) then
    return null;                                   -- nothing to do: no request sent
  end if;
  select value into v_url from private.job_settings where name = 'backfill_cron_url';
  select value into v_secret from private.job_settings where name = 'backfill_cron_secret';
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 110000);
end;
$$;
revoke execute on function public.wati_backfill_tick() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'wati-backfill';
select cron.schedule('wati-backfill', '30 seconds', 'select public.wati_backfill_tick()');
