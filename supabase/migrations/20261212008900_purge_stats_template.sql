-- =============================================================================
-- MV Connect · 8900 · "Delete forever" for an archived stats template
-- Owner (2026-12-12): "remove the test data and let the super admin have the access
-- to delete it." Same pattern as every other purge_* function (migration 2700):
-- refuses anything that is not archived, switches on the "taskhub.purge" flag for
-- its own transaction to get past the no-delete / append-only triggers. Who may call
-- it (Super Admin only) is checked in canPurge() (src/server/purge.ts).
--
-- One extra rule: a template that has any stats sent against it is refused. Those
-- numbers are real reports (owner, 2026-12-11: "the stats which receive must not be
-- deleted"), and each one is also a chat card linked to a message — such a template
-- can only be archived, never deleted.
-- =============================================================================

create or replace function public.purge_stats_template(p_template uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.stats_templates where id = p_template and archived_at is not null
  ) then
    raise exception 'Only archived stats templates can be deleted' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stats_submissions where template_id = p_template) then
    raise exception 'This template has stats sent against it; archive it instead'
      using errcode = 'P0001';
  end if;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.stats_review_log where template_id = p_template;
  delete from public.stats_day_approvals where template_id = p_template;
  delete from public.stats_lead_allotments where template_id = p_template;
  delete from public.stats_template_versions where template_id = p_template;
  delete from public.stats_templates where id = p_template;
end;
$$;

revoke execute on function public.purge_stats_template(uuid) from public, anon, authenticated;
grant execute on function public.purge_stats_template(uuid) to service_role;
