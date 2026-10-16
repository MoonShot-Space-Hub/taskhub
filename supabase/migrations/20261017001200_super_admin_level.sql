-- =============================================================================
-- MK TaskHub · 1200 · New top access level: SUPER_ADMIN
-- Owner's order (2026-10-16): Employee → HOD → Manager → HR Admin → Admin → Super Admin.
-- Stored codes stay as they are (renaming enum values would break saved rules):
--   MEMBER = Employee (HOD = MEMBER who leads a team) · MANAGER = Manager ·
--   ADMIN = HR Admin · FOUNDER = Admin · SUPER_ADMIN = Super Admin (new).
-- The new value is added on its own: Postgres only lets later migrations use it.
-- =============================================================================

alter type public.access_level add value if not exists 'SUPER_ADMIN';
