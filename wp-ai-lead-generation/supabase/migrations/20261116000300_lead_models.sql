-- Trained ML models are stored in the database so serverless hosts (Vercel),
-- which have no persistent disk, can load the latest model on every cold start.
create table if not exists public.lead_models (
  id         bigserial primary key,
  version    text not null unique,
  meta       jsonb not null default '{}',
  blob       bytea not null,
  created_at timestamptz not null default now()
);
alter table public.lead_models enable row level security;
revoke all on public.lead_models from anon, authenticated;
revoke all on sequence public.lead_models_id_seq from anon, authenticated;
grant all on public.lead_models to service_role;
grant all on sequence public.lead_models_id_seq to service_role;

-- Lease lock so only one instance runs the scoring job at a time
create table if not exists public.lead_job_locks (
  name         text primary key,
  locked_until timestamptz not null
);
alter table public.lead_job_locks enable row level security;
revoke all on public.lead_job_locks from anon, authenticated;
grant all on public.lead_job_locks to service_role;
