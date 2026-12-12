-- =============================================================================
-- MK TaskHub · 8800 · MV Stats: an event template's dates and its own callers
-- Owner, 2026-12-12: "Sagar will create a template, he will select the employees for
-- that template event who will call, after that we will allocate leads to them, and
-- he will select the time range from start date and end date... every day that user
-- needs to send stats." So a template version may carry:
--   * starts_on / ends_on: the event's days. Stats can only be sent for a day inside
--     them, and Team Stats can show "the whole event". null = no fixed dates (a plain
--     daily template, as before).
--   * caller_ids: the people picked to call for it. Only they see it in Submit Stats,
--     and only they are expected each day (review, leads, reminders). Empty = the
--     whole team, as before.
-- The daily send-by time is the existing deadline_time; at that time each event day,
-- a picked caller who hasn't sent (and isn't on leave) gets a reminder.
-- Additive only: every existing version keeps null dates and no callers.
-- =============================================================================

alter table public.stats_template_versions
  add column starts_on date,
  add column ends_on date,
  add column caller_ids uuid[] not null default '{}',
  add constraint stats_template_versions_dates_check
    check (starts_on is null or ends_on is null or ends_on >= starts_on),
  add constraint stats_template_versions_callers_check
    check (cardinality(caller_ids) <= 300);
