-- =============================================================================
-- MK TaskHub · 2200 · Subscription status + history for tool accounts, renewal reminders
-- Owner (2026-10-19):
--   * Renewal date set → remind the HOD of the tool's team, the AI Automation team and
--     the Manager (Devang) 48 hours and 24 hours before.
--   * Each account is Active, Paused or Cancelled. Every change is kept (who, when, why)
--     so when a tool is stopped now and started again months later, the story is there.
-- =============================================================================

alter table public.tool_accounts
  add column subscription text not null default 'active'
    check (subscription in ('active', 'paused', 'cancelled')),
  add column subscription_changed_at timestamptz,
  add column renewal_alert_2d date,   -- renewal date the 48-hour reminder was sent for
  add column renewal_alert_1d date;   -- renewal date the 24-hour reminder was sent for

-- The account's story: status changes, renewal / plan / price changes. Append-only.
create table public.tool_account_events (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.tool_accounts (id),
  employee_id uuid references public.employees (id),          -- who (null = the system)
  kind text not null check (kind in ('created', 'status', 'renewal', 'plan', 'price')),
  old_value text not null default '' check (char_length(old_value) <= 300),
  new_value text not null default '' check (char_length(new_value) <= 300),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index tool_account_events_account_idx on public.tool_account_events (account_id, created_at desc);
select public.protect_append_only('public.tool_account_events');

alter table public.tool_account_events enable row level security;
create policy "See tool account history" on public.tool_account_events
  for select to authenticated
  using (public.is_tools_keeper() or public.has_company_view());

revoke insert, update, delete, truncate, references, trigger on public.tool_account_events from authenticated;
revoke all on public.tool_account_events from anon;
grant select on public.tool_account_events to authenticated;

-- Accounts already there start their story today.
insert into public.tool_account_events (account_id, employee_id, kind, new_value, created_at)
select id, created_by, 'created', 'active', created_at from public.tool_accounts;
