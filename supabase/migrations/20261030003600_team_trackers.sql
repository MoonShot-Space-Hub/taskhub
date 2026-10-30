-- =============================================================================
-- MK TaskHub · 3600 · Version 1.7: team trackers (Content, Sales, Student Support)
-- Owner (2026-10-30): "do 1.6, 1.7 and 2.0". The tracker form had no answers yet, so the
-- three trackers start from the owner's V2 brief; HODs can change stages and boxes later.
--   * trackers: one per team workflow, with its stages (columns) and boxes (fields).
--   * tracker_items: one row per piece of work (a reel, a lead, a support problem).
--   * tracker_item_history: append-only, written by a trigger (who, when, old → new).
--   * Seen and used by the team (members + HOD) and everyone with the company view.
--   * Nothing is deleted: items and trackers are archived.
-- =============================================================================

create table public.trackers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  team_id uuid not null references public.teams (id),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  item_label text not null default 'Item' check (char_length(item_label) between 1 and 30),
  -- [{ "key": "idea", "label": "Idea", "end": null | "won" | "lost" }]
  stages jsonb not null check (jsonb_typeof(stages) = 'array' and jsonb_array_length(stages) between 2 and 20),
  -- [{ "key": "platform", "label": "Platform", "type": "text|number|money|date|choice|link|phone", "options": [] }]
  fields jsonb not null default '[]' check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 20),
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trackers_team_idx on public.trackers (team_id) where archived_at is null;

create table public.tracker_items (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  tracker_id uuid not null references public.trackers (id),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  stage text not null check (char_length(stage) between 1 and 40),
  owner_id uuid references public.employees (id),
  due_date date,
  "values" jsonb not null default '{}' check (jsonb_typeof("values") = 'object'),
  archived_at timestamptz,
  created_by uuid not null references public.employees (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tracker_items_tracker_idx on public.tracker_items (tracker_id, stage) where archived_at is null;
create index tracker_items_owner_idx on public.tracker_items (owner_id) where archived_at is null;

create table public.tracker_item_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.tracker_items (id),
  actor_id uuid references public.employees (id),
  actor_label text not null default '',
  field text not null,                    -- 'created', 'stage', 'title', 'owner_id', 'due_date', 'archived', or a box key
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index tracker_item_history_item_idx on public.tracker_item_history (item_id, id);

create trigger trackers_touch before update on public.trackers
  for each row execute function public.touch_updated_at();
create trigger tracker_items_touch before update on public.tracker_items
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.trackers');
select public.protect_from_delete('public.tracker_items');
select public.protect_append_only('public.tracker_item_history');

-- Every change to an item lands in its history (like task_history).
create or replace function public.tracker_items_record_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(public.request_actor_id(), public.current_employee_id());
  v_label text := case when v_actor is null then 'Manual' else '' end;
  v_field text;
  v_key text;
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.tracker_item_history (item_id, actor_id, actor_label, field, old_value, new_value)
    values (new.id, coalesce(v_actor, new.created_by), v_label, 'created', null, new.title);
    return new;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach v_field in array array['title', 'stage', 'owner_id', 'due_date'] loop
    if v_old -> v_field is distinct from v_new -> v_field then
      insert into public.tracker_item_history (item_id, actor_id, actor_label, field, old_value, new_value)
      values (new.id, v_actor, v_label, v_field, v_old ->> v_field, v_new ->> v_field);
    end if;
  end loop;
  if (old.archived_at is null) <> (new.archived_at is null) then
    insert into public.tracker_item_history (item_id, actor_id, actor_label, field, old_value, new_value)
    values (new.id, v_actor, v_label, 'archived', null,
            case when new.archived_at is null then 'restored' else 'archived' end);
  end if;
  for v_key in
    select k from jsonb_object_keys(old."values") k
    union
    select k from jsonb_object_keys(new."values") k
  loop
    if old."values" -> v_key is distinct from new."values" -> v_key then
      insert into public.tracker_item_history (item_id, actor_id, actor_label, field, old_value, new_value)
      values (new.id, v_actor, v_label, v_key, old."values" ->> v_key, new."values" ->> v_key);
    end if;
  end loop;
  return new;
end;
$$;

create trigger tracker_items_history after insert or update on public.tracker_items
  for each row execute function public.tracker_items_record_history();
revoke execute on function public.tracker_items_record_history() from public, anon, authenticated;

-- Who sees a team's trackers: its members and HOD, and everyone with the company view.
create or replace function public.can_use_tracker_for(p_employee uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees e where e.id = p_employee and e.active)
     and (public.has_company_view_for(p_employee)
          or p_team = any (public.employee_team_ids(p_employee))
          or p_team = any (public.lead_team_ids(p_employee)))
$$;
revoke execute on function public.can_use_tracker_for(uuid, uuid) from public, anon;
grant execute on function public.can_use_tracker_for(uuid, uuid) to authenticated;

alter table public.trackers enable row level security;
alter table public.tracker_items enable row level security;
alter table public.tracker_item_history enable row level security;

create policy "See my teams' trackers" on public.trackers
  for select to authenticated
  using (public.can_use_tracker_for(public.current_employee_id(), team_id));

create policy "See items of my teams' trackers" on public.tracker_items
  for select to authenticated
  using (exists (
    select 1 from public.trackers t
     where t.id = tracker_id
       and public.can_use_tracker_for(public.current_employee_id(), t.team_id)
  ));

create policy "See history of items I can see" on public.tracker_item_history
  for select to authenticated
  using (exists (
    select 1 from public.tracker_items i
      join public.trackers t on t.id = i.tracker_id
     where i.id = item_id
       and public.can_use_tracker_for(public.current_employee_id(), t.team_id)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.trackers, public.tracker_items, public.tracker_item_history from authenticated;
revoke all on public.trackers, public.tracker_items, public.tracker_item_history from anon;
grant select on public.trackers, public.tracker_items, public.tracker_item_history to authenticated;

-- ---------------------------------------------------------------------------
-- The three starting trackers (from the owner's V2 brief). HODs can change them.
-- ---------------------------------------------------------------------------

insert into public.trackers (slug, team_id, name, item_label, stages, fields, position)
select 'content', t.id, 'Content', 'Content piece',
  '[{"key":"idea","label":"Idea"},{"key":"script","label":"Script"},
    {"key":"script_approval","label":"Script approval"},{"key":"shoot","label":"Shoot"},
    {"key":"editing","label":"Editing"},{"key":"thumbnail","label":"Thumbnail"},
    {"key":"caption","label":"Caption"},{"key":"final_approval","label":"Final approval"},
    {"key":"scheduled","label":"Scheduled"},{"key":"published","label":"Published","end":"won"}]'::jsonb,
  '[{"key":"platform","label":"Platform","type":"choice",
     "options":["Instagram","YouTube","Facebook","LinkedIn","WhatsApp","Telegram"]},
    {"key":"account","label":"Account","type":"choice",
     "options":["Vishal Malkan","Meghana Malkan","Malkansview"]},
    {"key":"type","label":"Type","type":"choice",
     "options":["Reel","Post","Story","Short","Video","Live","Blog","Newsletter"]},
    {"key":"publish_date","label":"Publish date","type":"date"},
    {"key":"link","label":"Link","type":"link"},
    {"key":"notes","label":"Notes","type":"text"}]'::jsonb,
  1
from public.teams t where t.slug = 'content'
on conflict (slug) do nothing;

insert into public.trackers (slug, team_id, name, item_label, stages, fields, position)
select 'sales', t.id, 'Sales leads', 'Lead',
  '[{"key":"new","label":"New lead"},{"key":"contacted","label":"Contacted"},
    {"key":"interested","label":"Interested"},{"key":"follow_up","label":"Follow-up"},
    {"key":"hot","label":"Hot lead"},{"key":"payment_pending","label":"Payment pending"},
    {"key":"converted","label":"Converted","end":"won"},
    {"key":"not_interested","label":"Not interested","end":"lost"}]'::jsonb,
  '[{"key":"phone","label":"Phone","type":"phone"},
    {"key":"city","label":"City","type":"text"},
    {"key":"source","label":"Source","type":"choice",
     "options":["Ads","Website","Social Media","WhatsApp","Referral","Walk-in","Event","Webinar"]},
    {"key":"product","label":"Interested in","type":"text"},
    {"key":"value","label":"Deal value (₹)","type":"money"},
    {"key":"next_follow_up","label":"Next follow-up","type":"date"},
    {"key":"lost_reason","label":"Not interested because","type":"text"}]'::jsonb,
  2
from public.teams t where t.slug = 'sales'
on conflict (slug) do nothing;

insert into public.trackers (slug, team_id, name, item_label, stages, fields, position)
select 'support', t.id, 'Student support', 'Problem',
  '[{"key":"open","label":"Open"},{"key":"working","label":"Working on it"},
    {"key":"waiting","label":"Waiting for student"},{"key":"solved","label":"Solved","end":"won"}]'::jsonb,
  '[{"key":"student","label":"Student","type":"text"},
    {"key":"contact","label":"Phone / email","type":"phone"},
    {"key":"category","label":"Category","type":"choice",
     "options":["Login","Payment","Course access","Technical","Other"]},
    {"key":"came_by","label":"Came by","type":"choice","options":["Call","WhatsApp","Email"]},
    {"key":"priority","label":"Priority","type":"choice","options":["Low","Medium","High"]}]'::jsonb,
  3
from public.teams t where t.slug = 'support'
on conflict (slug) do nothing;
