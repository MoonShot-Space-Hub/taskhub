-- A WhatsApp number per person (owner, 2026-12-11): used to also send alerts via
-- Wati/WhatsApp, alongside the bell list and phone/desktop push. Blank by default —
-- set per person in Admin -> People, for the few people who need it right now, same
-- as employees.notes: private, never read by a plain signed-in session.
alter table public.employees add column phone text not null default '';
-- no-authenticated-grant: phone
