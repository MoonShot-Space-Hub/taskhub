-- TaskHub schema: teams, members, invites, projects and tasks.
-- Run this once in the Supabase dashboard (SQL Editor -> New query -> paste -> Run).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  email text not null,
  invited_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (team_id, email)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  color text not null default 'indigo',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid references public.profiles (id) on delete set null,
  due_date date,
  position double precision not null default 0,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index on public.team_members (user_id);
create index on public.team_invites (lower(email));
create index on public.projects (team_id);
create index on public.tasks (project_id, status, position);
create index on public.tasks (assignee_id);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies don't recurse)
-- ---------------------------------------------------------------------------

create or replace function public.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members where team_id = p_team_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_team_owner(p_team_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = p_team_id and user_id = auth.uid() and role = 'owner'
  );
$$;

create or replace function public.can_access_project(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects p
    join team_members m on m.team_id = p.team_id
    where p.id = p_project_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.shares_team_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members a
    join team_members b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

-- Joins the signed-in user to every team that invited their email address.
create or replace function public.accept_my_invites()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count integer;
begin
  if auth.uid() is null or v_email = '' then
    return 0;
  end if;

  insert into team_members (team_id, user_id, role)
  select team_id, auth.uid(), 'member'
  from team_invites
  where lower(email) = v_email
  on conflict do nothing;
  get diagnostics v_count = row_count;

  delete from team_invites where lower(email) = v_email;
  return v_count;
end;
$$;

-- Creates a team and makes the caller its owner in one step.
create or replace function public.create_team(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  insert into teams (name, created_by) values (trim(p_name), auth.uid())
  returning id into v_team_id;

  insert into team_members (team_id, user_id, role) values (v_team_id, auth.uid(), 'owner');
  return v_team_id;
end;
$$;

-- Creates a profile for every new sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keeps updated_at / completed_at current on tasks.
create or replace function public.touch_task()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (old.status is distinct from 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger tasks_touch
  before update on public.tasks
  for each row execute function public.touch_task();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;

create policy "See own and teammates' profiles" on public.profiles
  for select using (id = auth.uid() or public.shares_team_with(id));
create policy "Edit own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

create policy "Members see their teams" on public.teams
  for select using (public.is_team_member(id));
create policy "Owners rename teams" on public.teams
  for update using (public.is_team_owner(id));

create policy "Members see team members" on public.team_members
  for select using (public.is_team_member(team_id));
create policy "Owners remove members, anyone can leave" on public.team_members
  for delete using (public.is_team_owner(team_id) or user_id = auth.uid());

create policy "Members see invites" on public.team_invites
  for select using (public.is_team_member(team_id));
create policy "Members invite" on public.team_invites
  for insert with check (public.is_team_member(team_id) and invited_by = auth.uid());
create policy "Members cancel invites" on public.team_invites
  for delete using (public.is_team_member(team_id));

create policy "Members see projects" on public.projects
  for select using (public.is_team_member(team_id));
create policy "Members create projects" on public.projects
  for insert with check (public.is_team_member(team_id) and created_by = auth.uid());
create policy "Members edit projects" on public.projects
  for update using (public.is_team_member(team_id));
create policy "Members delete projects" on public.projects
  for delete using (public.is_team_member(team_id));

create policy "Members see tasks" on public.tasks
  for select using (public.can_access_project(project_id));
create policy "Members create tasks" on public.tasks
  for insert with check (public.can_access_project(project_id) and created_by = auth.uid());
create policy "Members edit tasks" on public.tasks
  for update using (public.can_access_project(project_id))
  with check (public.can_access_project(project_id));
create policy "Members delete tasks" on public.tasks
  for delete using (public.can_access_project(project_id));
