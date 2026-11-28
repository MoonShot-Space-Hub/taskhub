-- =============================================================================
-- MK TaskHub · 6800 · "Delete forever" for archived SOPs and Trainings
-- Owner (2026-11-28): "the training and SOPs can be deleted by the AI automation
-- team if once it is in archived, so they can be deleted." Mirrors the Super Admin's
-- existing purge_* pattern (migration 2700): refuses anything not archived, switches
-- on the "taskhub.purge" flag for its own transaction to get past the no-delete
-- triggers, and returns any stored files nobody else uses any more (the server
-- removes them from storage). Who may call this — the AI & Automation team too, not
-- Super Admin only — is checked in canPurge() (src/server/purge.ts), same as every
-- other purge_* function; the database only enforces "must already be archived".
-- =============================================================================

create or replace function public.purge_sop(p_sop uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if not exists (select 1 from public.sops where id = p_sop and archived_at is not null) then
    raise exception 'Only archived SOPs can be deleted' using errcode = 'P0001';
  end if;
  select pdf_path into v_path from public.sops where id = p_sop;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.sops where id = p_sop;
  if v_path is not null then
    return next v_path;
  end if;
end;
$$;

create or replace function public.purge_training(p_training uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pdf text;
  v_steps jsonb;
  v_path text;
begin
  if not exists (
    select 1 from public.trainings where id = p_training and archived_at is not null
  ) then
    raise exception 'Only archived trainings can be deleted' using errcode = 'P0001';
  end if;
  select pdf_path, steps into v_pdf, v_steps from public.trainings where id = p_training;
  perform set_config('taskhub.purge', 'on', true);
  delete from public.training_assignments where training_id = p_training;
  delete from public.training_completions where training_id = p_training;
  delete from public.trainings where id = p_training;
  if v_pdf is not null then
    return next v_pdf;
  end if;
  for v_path in
    select elem ->> 'image'
      from jsonb_array_elements(coalesce(v_steps, '[]'::jsonb)) as elem
     where elem ->> 'image' is not null
  loop
    return next v_path;
  end loop;
end;
$$;

revoke execute on function public.purge_sop(uuid) from public, anon, authenticated;
revoke execute on function public.purge_training(uuid) from public, anon, authenticated;
grant execute on function public.purge_sop(uuid) to service_role;
grant execute on function public.purge_training(uuid) to service_role;
