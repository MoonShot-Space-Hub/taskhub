-- =============================================================================
-- MV Connect · 4900 · Version 2.19: speed indexes (owner, 2026-11-23: "everyone uses the
-- app from today; make it fast")
-- Indexes only: no table, column or row changes. Each one covers a link (foreign key)
-- that the app or the database follows often and that had no index yet (Supabase
-- performance advisor "unindexed foreign keys"), or the new "I gave" task list.
-- Rarely used links (who last edited a setting, etc.) are left out on purpose: every
-- index makes writes a little slower.
-- The tables are small, so a plain CREATE INDEX (short lock) is fine inside a migration.
-- =============================================================================

-- Tasks → "I gave": tasks I created, by status (open first).
create index if not exists tasks_created_by_status_idx
  on public.tasks (created_by, status);

-- Chats: who sent a message, replies, attached files, reactions and "delete for me".
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists messages_reply_to_idx
  on public.messages (reply_to) where reply_to is not null;
create index if not exists messages_file_idx
  on public.messages (file_id) where file_id is not null;
create index if not exists message_reactions_employee_idx
  on public.message_reactions (employee_id);
create index if not exists message_hidden_employee_idx
  on public.message_hidden (employee_id);

-- Task screens: comments by person, files on a task, history by person.
create index if not exists task_comments_author_idx on public.task_comments (author_id);
create index if not exists task_files_file_idx on public.task_files (file_id);
create index if not exists task_history_actor_idx on public.task_history (actor_id);

-- Approvals ("Need more time", "Ask another team") I asked for.
create index if not exists approvals_requested_by_idx
  on public.approvals (requested_by, status);

-- Follow-ups per person and per task.
create index if not exists followups_employee_idx on public.followups (employee_id);
create index if not exists followups_task_idx on public.followups (task_id);

-- Projects and project tasks per person (Home, Projects, Calendar person filter).
create index if not exists projects_owner_idx on public.projects (owner_id);
create index if not exists project_tasks_owner_idx on public.project_tasks (owner_id);

-- Reporting line (approver lookups, "my people").
create index if not exists employees_reports_to_idx on public.employees (reports_to);

-- Files by uploader and team (storage page, team files).
create index if not exists files_uploaded_by_idx on public.files (uploaded_by);
create index if not exists files_team_idx on public.files (team_id);
