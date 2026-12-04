-- =============================================================================
-- MV Connect · 7400 · SOPs and Trainings: one continuous document editor
-- Owner (2026-12-04): "any employee should be able to create a training document or
-- SOP without requiring instructions" — replacing the section/box authoring screen
-- with one rich-text document per record. `doc_html` holds that document (sanitized
-- HTML, written only by src/lib/rich-doc.ts's sanitizeDocHtml before every save).
-- Purely additive: nullable, no backfill, no change to the existing `steps` /
-- `sections` columns, which stay exactly as they were for every record written
-- before this migration — a safe, non-destructive change, not a data migration.
-- Both tables already `grant select on ... to authenticated` for the whole row
-- (2026-10-22 / 2026-11-23), so a new column needs no extra grant statement (that
-- rule only applies to `employees` / `tool_accounts`, checked by
-- npm run check:column-grants).
-- =============================================================================

alter table public.trainings add column doc_html text;
alter table public.sops add column doc_html text;
