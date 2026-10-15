"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeam, getCurrentUser, getMyTeams, TEAM_COOKIE } from "@/lib/data";
import type { FormState } from "./auth";

async function setTeamCookie(teamId: string) {
  (await cookies()).set(TEAM_COOKIE, teamId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function createTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Give your team a name." };

  await getCurrentUser();
  const supabase = await createClient();
  const { data: teamId, error } = await supabase.rpc("create_team", { p_name: name });
  if (error) return { error: error.message };

  await setTeamCookie(teamId as string);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function switchTeam(teamId: string) {
  const teams = await getMyTeams();
  if (!teams.some((t) => t.id === teamId)) return;
  await setTeamCookie(teamId);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function inviteMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };

  const user = await getCurrentUser();
  const team = await getCurrentTeam();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("team_members")
    .select("user_id, profile:profiles!inner(email)")
    .eq("team_id", team.id)
    .eq("profile.email", email)
    .maybeSingle();
  if (existing) return { error: `${email} is already in ${team.name}.` };

  const { error } = await supabase
    .from("team_invites")
    .insert({ team_id: team.id, email, invited_by: user.id });
  if (error) {
    return { error: error.code === "23505" ? `${email} is already invited.` : error.message };
  }

  revalidatePath("/team");
  return {
    message: `Invited ${email}. They join ${team.name} when they sign up or log in with that email.`,
  };
}

export async function cancelInvite(inviteId: string) {
  const supabase = await createClient();
  await supabase.from("team_invites").delete().eq("id", inviteId);
  revalidatePath("/team");
}

export async function removeMember(userId: string) {
  const team = await getCurrentTeam();
  const supabase = await createClient();
  await supabase.from("team_members").delete().eq("team_id", team.id).eq("user_id", userId);
  revalidatePath("/", "layout");
}

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (!fullName) return { error: "Enter your name." };

  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}
