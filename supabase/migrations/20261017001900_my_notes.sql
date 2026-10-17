-- =============================================================================
-- MK TaskHub · 1900 · My Notes (a private notebook for every person)
-- Owner (2026-10-17): each person keeps anything they like — text, photos, PDFs and
-- audio recordings (up to 30 minutes) — and can download it any time, or send a
-- recording / note to anyone in a chat.
--   * PRIVATE: only the person can read their notes (not even Admins). Sharing to a
--     chat makes a copy of that one note or file for the chat.
--   * Files live in the private "chat-files" bucket under notes/<employee id>/ and are
--     only handed out by the server after checking the owner.
--   * Nothing is deleted: notes and attachments are archived.
-- =============================================================================

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.employees (id),
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  pinned boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_owner_idx on public.notes (owner_id, updated_at desc);

create table public.note_files (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes (id),
  owner_id uuid not null references public.employees (id),
  storage_path text not null unique check (storage_path like 'notes/%'),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size bigint not null check (size >= 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds between 0 and 1800),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index note_files_note_idx on public.note_files (note_id) where archived_at is null;

create trigger notes_touch before update on public.notes
  for each row execute function public.touch_updated_at();
select public.protect_from_delete('public.notes');
select public.protect_from_delete('public.note_files');

alter table public.notes enable row level security;
alter table public.note_files enable row level security;

-- Strictly private: only the owner (no company-wide view here on purpose).
create policy "Only my notes" on public.notes
  for select to authenticated using (owner_id = public.current_employee_id());
create policy "Only my note files" on public.note_files
  for select to authenticated using (owner_id = public.current_employee_id());

revoke insert, update, delete, truncate, references, trigger on public.notes, public.note_files from authenticated;
revoke all on public.notes, public.note_files from anon;
grant select on public.notes, public.note_files to authenticated;

-- Recordings: the bucket must accept 30-minute audio (32 kbit/s ≈ 7 MB; allow 25 MB).
update storage.buckets set file_size_limit = 26214400 where id = 'chat-files';
