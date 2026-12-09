-- =============================================================================
-- MK TaskHub · 8300 · MV Stats, part 2: Submit Stats (Messages)
-- A daily (or per-campaign) stats report, submitted from a team chat ("+ → Submit
-- Stats"), against that team's current reporting template (8200). One row per
-- employee + template + reporting date + campaign is the single source of truth —
-- submitting again for the same day/campaign corrects it in place (an upsert), so
-- Home and Analytics (later PRs) never double-count. Nothing is overwritten in the
-- chat itself: every submit or correction posts its own new message (kind = 'stats'),
-- a plain, immutable snapshot of what was true at that moment — same idea as a poll's
-- own message, and the same append-only shape as task_history / tracker_item_history.
--   * stats_submissions: the one living row per employee/template/date/campaign.
--   * stats_submission_cards: one per chat message, a frozen copy of the values shown.
--   * stats_submission_history: append-only — every correction, who and what changed.
-- =============================================================================

alter table public.messages drop constraint messages_kind_check;
alter table public.messages
  add constraint messages_kind_check check (kind in ('text', 'system', 'ai', 'poll', 'stats'));

create table public.stats_submissions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  template_id uuid not null references public.stats_templates (id),
  template_version integer not null check (template_version > 0),
  employee_id uuid not null references public.employees (id),
  reporting_date date not null,
  -- '' when this team's template has no campaigns.
  campaign text not null default '' check (char_length(campaign) <= 60),
  "values" jsonb not null default '{}' check (jsonb_typeof("values") = 'object'),
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, template_id, reporting_date, campaign)
);
create index stats_submissions_team_idx on public.stats_submissions (team_id, reporting_date);
create index stats_submissions_employee_idx on public.stats_submissions (employee_id, reporting_date);

create table public.stats_submission_cards (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null unique references public.messages (id),
  submission_id uuid not null references public.stats_submissions (id),
  conversation_id uuid not null references public.conversations (id),
  -- Carried along from the submission so the chat card never needs a second join —
  -- true snapshot values, not a live view of today's stats_submissions row.
  team_id uuid not null references public.teams (id),
  reporting_date date not null,
  campaign text not null default '',
  -- true when this employee already had a submission for this date/campaign before
  -- this card was posted (a correction, not the first submit).
  is_correction boolean not null default false,
  -- [{ "key":"calls_done", "label":"Calls Done", "value":42 }] — the template's
  -- showOnChatSummary fields, with their label, frozen at submit time: still readable
  -- even if the template's labels or fields change later.
  "values" jsonb not null check (jsonb_typeof("values") = 'array'),
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now()
);
create index stats_submission_cards_submission_idx
  on public.stats_submission_cards (submission_id, created_at);

create table public.stats_submission_history (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.stats_submissions (id),
  actor_id uuid references public.employees (id),
  field text not null,      -- 'created', 'template_version', or a reporting field key
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index stats_submission_history_submission_idx on public.stats_submission_history (submission_id, id);

create trigger stats_submissions_touch before update on public.stats_submissions
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.stats_submissions');
select public.protect_append_only('public.stats_submission_cards');
select public.protect_append_only('public.stats_submission_history');

-- Every correction lands in the history (like tracker_item_history).
create or replace function public.stats_submissions_record_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_key text;
begin
  if tg_op = 'INSERT' then
    insert into public.stats_submission_history (submission_id, actor_id, field, old_value, new_value)
    values (new.id, coalesce(v_actor, new.created_by), 'created', null, new.reporting_date::text);
    return new;
  end if;

  if old.template_version is distinct from new.template_version then
    insert into public.stats_submission_history (submission_id, actor_id, field, old_value, new_value)
    values (new.id, v_actor, 'template_version', old.template_version::text, new.template_version::text);
  end if;
  for v_key in
    select k from jsonb_object_keys(old."values") k
    union
    select k from jsonb_object_keys(new."values") k
  loop
    if old."values" -> v_key is distinct from new."values" -> v_key then
      insert into public.stats_submission_history (submission_id, actor_id, field, old_value, new_value)
      values (new.id, v_actor, v_key, old."values" ->> v_key, new."values" ->> v_key);
    end if;
  end loop;
  return new;
end;
$$;

create trigger stats_submissions_history after insert or update on public.stats_submissions
  for each row execute function public.stats_submissions_record_history();
revoke execute on function public.stats_submissions_record_history() from public, anon, authenticated;

-- Sees a team's whole stats picture (every employee's submissions, not just their own):
-- its HOD, and everyone with the company view. A plain team member still reads their
-- own rows regardless (see the policy below) — this is only the "someone else's" reach.
create or replace function public.can_see_team_stats_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees e where e.id = p_employee and e.active)
     and (public.has_company_view_for(p_employee) or p_team = any (public.lead_team_ids(p_employee)))
$$;
revoke execute on function public.can_see_team_stats_for(uuid, uuid) from public, anon;
grant execute on function public.can_see_team_stats_for(uuid, uuid) to authenticated;

alter table public.stats_submissions enable row level security;
alter table public.stats_submission_cards enable row level security;
alter table public.stats_submission_history enable row level security;

create policy "See my own stats, or my team's as HOD / company view" on public.stats_submissions
  for select to authenticated
  using (
    employee_id = public.current_employee_id()
    or public.can_see_team_stats_for(public.current_employee_id(), team_id)
  );

create policy "See stats cards in my chats" on public.stats_submission_cards
  for select to authenticated
  using (public.is_conversation_member_for(public.current_employee_id(), conversation_id));

create policy "See history of stats I can see" on public.stats_submission_history
  for select to authenticated
  using (exists (
    select 1 from public.stats_submissions s
     where s.id = submission_id
       and (s.employee_id = public.current_employee_id()
            or public.can_see_team_stats_for(public.current_employee_id(), s.team_id))
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.stats_submissions, public.stats_submission_cards, public.stats_submission_history
  from authenticated;
revoke all on public.stats_submissions, public.stats_submission_cards, public.stats_submission_history
  from anon;
grant select on public.stats_submissions, public.stats_submission_cards, public.stats_submission_history
  to authenticated;
