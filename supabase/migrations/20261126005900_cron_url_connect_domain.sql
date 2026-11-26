-- =============================================================================
-- MK TaskHub · 5900 · Point the 5-minute tick at connect.mymoonshot.in (owner, 2026-11-26)
-- The app now also runs on Cloudflare at https://connect.mymoonshot.in (Vercel stays
-- live as a backup). Same function, same secret, only the URL changes.
-- =============================================================================

create or replace function public.call_app_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://connect.mymoonshot.in/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret,
                                  'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
