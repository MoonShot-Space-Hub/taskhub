-- Sync new WhatsApp users into leads every minute, inside the database (pg_cron).
-- Vercel's free plan only allows a daily cron, so the minute job runs in Supabase instead.
-- It only runs the SQL sync (new leads + student check). Chat scoring stays in the API and
-- runs automatically when the dashboard sees a lead with a newer chat than its score.

create extension if not exists pg_cron;

create or replace function public.leads_sync_tick()
returns json language plpgsql set search_path = public as $$
begin
  -- Skip this minute if the previous run (or the API's own refresh) is still going
  if not pg_try_advisory_xact_lock(hashtext('public.leads_refresh')) then
    return json_build_object('skipped', true);
  end if;
  return public.leads_refresh();
end;
$$;

revoke execute on function public.leads_sync_tick() from public, anon, authenticated;
grant execute on function public.leads_sync_tick() to service_role, leadgen_api;

-- (Re)create the job so this migration can be re-run safely
select cron.unschedule(jobid) from cron.job where jobname = 'lead-desk-sync';
select cron.schedule('lead-desk-sync', '* * * * *', 'select public.leads_sync_tick()');

-- Keep the job history table small (one row per minute adds up)
select cron.unschedule(jobid) from cron.job where jobname = 'lead-desk-sync-cleanup';
select cron.schedule('lead-desk-sync-cleanup', '15 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
