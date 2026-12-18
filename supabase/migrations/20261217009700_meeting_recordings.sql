-- =============================================================================
-- Meeting recordings + transcripts (owner, 2026-12-17).
--
-- "all the meetings, all the recordings will be saved in a folder called recordings
-- and another folder called transcribes" — recorded on the phone, transcribed
-- automatically (Workers AI: Whisper Large v3 Turbo first, Deepgram Nova-3 if Whisper
-- fails), later read by each department's AI agent.
--
-- * Shared with the recorder's department (owner's choice): the recorder, everyone in
--   or leading one of the recording's teams, and the Super Admin can read it.
-- * A recording is saved in pieces of about 5 minutes while it is still going, so a
--   dead phone or closed app mid-meeting loses at most the last few minutes. Each
--   piece is transcribed on its own; the transcript is the pieces in order.
-- * Writes only through the server (service role), like Notes. Nothing is deleted
--   (golden rule 3): protect_from_delete on both tables; "remove" = archived_at.
-- * New tables only: nothing existing is changed.
-- =============================================================================

create table public.meeting_recordings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.employees (id),
  team_ids uuid[] not null default '{}',
  title text not null default '' check (char_length(title) <= 200),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 14400),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index meeting_recordings_started_idx on public.meeting_recordings (started_at desc)
  where archived_at is null;
create index meeting_recordings_team_ids_idx on public.meeting_recordings using gin (team_ids);

create table public.meeting_recording_parts (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references public.meeting_recordings (id),
  part_no integer not null check (part_no between 0 and 199),
  storage_path text not null unique check (storage_path like 'recordings/%'),
  mime text not null,
  size bigint not null check (size >= 0),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 1800),
  status text not null default 'waiting'
    check (status in ('waiting', 'working', 'done', 'failed')),
  transcript text check (char_length(transcript) <= 200000),
  language text,
  engine text check (engine in ('whisper', 'deepgram')),
  attempts integer not null default 0,
  last_error text check (char_length(last_error) <= 500),
  claimed_at timestamptz,
  transcribed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (recording_id, part_no)
);
create index meeting_recording_parts_todo_idx on public.meeting_recording_parts (created_at)
  where status in ('waiting', 'working', 'failed');

select public.protect_from_delete('public.meeting_recordings');
select public.protect_from_delete('public.meeting_recording_parts');

-- Who may read a recording: its recorder, its department(s) (members and leads), and
-- the Super Admin.
create or replace function public.can_read_meeting_recording(p_owner uuid, p_team_ids uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
     where e.id = public.current_employee_id()
       and e.active
       and (
         e.id = p_owner
         or e.access_level = 'SUPER_ADMIN'
         or p_team_ids && (public.employee_team_ids(e.id) || public.lead_team_ids(e.id))
       )
  )
$$;
revoke execute on function public.can_read_meeting_recording(uuid, uuid[]) from public, anon;
grant execute on function public.can_read_meeting_recording(uuid, uuid[]) to authenticated;

alter table public.meeting_recordings enable row level security;
alter table public.meeting_recording_parts enable row level security;

create policy "Read department recordings" on public.meeting_recordings
  for select to authenticated
  using (public.can_read_meeting_recording(owner_id, team_ids));

create policy "Read department recording parts" on public.meeting_recording_parts
  for select to authenticated
  using (exists (
    select 1 from public.meeting_recordings r
     where r.id = recording_id
       and public.can_read_meeting_recording(r.owner_id, r.team_ids)
  ));

revoke insert, update, delete, truncate, references, trigger
  on public.meeting_recordings, public.meeting_recording_parts from authenticated;
revoke all on public.meeting_recordings, public.meeting_recording_parts from anon;
grant select on public.meeting_recordings, public.meeting_recording_parts to authenticated;
