import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Project, Task, Team, TeamInvite, TeamMember } from "@/lib/types";

export const TEAM_COOKIE = "taskhub_team";

/** The signed-in user's profile. Redirects to /login when signed out. */
export const getCurrentUser = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name")
    .eq("id", user.id)
    .single();

  return profile ?? { id: user.id, email: user.email ?? "", full_name: "" };
});

/** Teams the signed-in user belongs to, joining any pending invites first. */
export const getMyTeams = cache(async (): Promise<Team[]> => {
  const user = await getCurrentUser();
  const supabase = await createClient();
  await supabase.rpc("accept_my_invites");

  const { data } = await supabase
    .from("team_members")
    .select("team:teams(id, name)")
    .eq("user_id", user.id)
    .order("joined_at");

  return (data ?? []).map((row) => row.team as unknown as Team).filter(Boolean);
});

/** The team picked in the sidebar (or the first one). Redirects to onboarding if none. */
export const getCurrentTeam = cache(async (): Promise<Team> => {
  const teams = await getMyTeams();
  if (teams.length === 0) redirect("/onboarding");

  const picked = (await cookies()).get(TEAM_COOKIE)?.value;
  return teams.find((t) => t.id === picked) ?? teams[0];
});

export const getTeamMembers = cache(async (teamId: string): Promise<TeamMember[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_members")
    .select("user_id, role, joined_at, profile:profiles(id, email, full_name)")
    .eq("team_id", teamId)
    .order("joined_at");
  return (data ?? []) as unknown as TeamMember[];
});

export async function getTeamInvites(teamId: string): Promise<TeamInvite[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_invites")
    .select("id, email, created_at")
    .eq("team_id", teamId)
    .order("created_at");
  return data ?? [];
}

export type ProjectWithCounts = Project & { total: number; done: number };

export async function getProjects(teamId: string): Promise<ProjectWithCounts[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, team_id, name, description, color, created_at, tasks(status)")
    .eq("team_id", teamId)
    .order("created_at", { ascending: false });

  return (data ?? []).map(({ tasks, ...project }) => {
    const list = (tasks ?? []) as { status: string }[];
    return {
      ...project,
      total: list.length,
      done: list.filter((t) => t.status === "done").length,
    };
  });
}

/** A project in the current team, or null if it doesn't exist / isn't visible. */
export async function getProject(projectId: string): Promise<Project | null> {
  const team = await getCurrentTeam();
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, team_id, name, description, color, created_at")
    .eq("id", projectId)
    .eq("team_id", team.id)
    .maybeSingle();
  return data;
}

const TASK_COLUMNS =
  "id, project_id, title, description, status, priority, assignee_id, due_date, position, created_at, updated_at, completed_at";

export async function getProjectTasks(projectId: string): Promise<Task[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("project_id", projectId)
    .order("position");
  return data ?? [];
}

export type TaskWithProject = Task & { project: Pick<Project, "id" | "name" | "color"> };

export async function getTeamTasks(teamId: string): Promise<TaskWithProject[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tasks")
    .select(`${TASK_COLUMNS}, project:projects!inner(id, name, color, team_id)`)
    .eq("project.team_id", teamId)
    .order("due_date", { ascending: true, nullsFirst: false });
  return (data ?? []) as unknown as TaskWithProject[];
}
