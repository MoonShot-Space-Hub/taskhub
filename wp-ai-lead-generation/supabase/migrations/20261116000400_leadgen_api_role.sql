-- A dedicated database login for the lead API, so it never needs the main
-- `postgres` password (which n8n and the WhatsApp bot use).
--
-- Least privilege: read the bot's tables, write only the lead tables, and run
-- only the lead functions. BYPASSRLS because every table has RLS on with no
-- policies (they are closed to the public API keys).
--
-- The role is created WITHOUT a password. Set one yourself in the Supabase SQL editor:
--   alter role leadgen_api with password '<a long random password>';
-- Then connect through the transaction pooler as user  leadgen_api.<project-ref>
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'leadgen_api') then
    create role leadgen_api login bypassrls noinherit connection limit 20;
  end if;
end $$;

alter role leadgen_api set statement_timeout = '60s';
alter role leadgen_api set search_path = public;

grant usage on schema public to leadgen_api;

-- Read-only: the bot's data
grant select on public.mkv_users, public.mkv_messages, public.mkv_requests,
                public.people, public.enrollments, public.programs to leadgen_api;

-- Read/write: the lead system's own tables
grant select, insert, update, delete on public.leads, public.lead_imports,
                                        public.lead_models, public.lead_job_locks to leadgen_api;
grant usage, select on sequence public.leads_id_seq, public.lead_imports_id_seq,
                                public.lead_models_id_seq to leadgen_api;

-- Only the functions the API calls (directly or inside the lead functions)
grant execute on function
  public.lead_phone10(text), public.lead_student_courses(text, text), public.lead_is_student(text, text),
  public.leads_refresh(), public.leads_import(jsonb, text, text, boolean), public.leads_apply_scores(jsonb),
  public.lead_dashboard_stats(), public.program_code_for(text), public.clean_text(text), public.norm_mobile(text)
  to leadgen_api;
