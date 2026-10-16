-- =============================================================================
-- MK TaskHub · 1400 · Live updates for tasks, approvals and meeting invites
-- Owner (2026-10-16): "I need to refresh every time." The app now refreshes a screen
-- by itself when something it shows changes. Supabase Realtime only sends each person
-- the rows Row Level Security lets them read, so nobody learns about other teams.
-- =============================================================================

alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.approvals;
alter publication supabase_realtime add table public.meeting_attendees;
