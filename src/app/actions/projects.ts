"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeam, getCurrentUser } from "@/lib/data";
import { PROJECT_COLORS } from "@/lib/types";
import type { FormState } from "./auth";

function readColor(formData: FormData) {
  const color = String(formData.get("color") ?? "");
  return (PROJECT_COLORS as readonly string[]).includes(color) ? color : "indigo";
}

export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) return { error: "Give the project a name." };

  const user = await getCurrentUser();
  const team = await getCurrentTeam();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({
      team_id: team.id,
      name,
      description,
      color: readColor(formData),
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect(`/projects/${data.id}`);
}

export async function updateProject(
  projectId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) return { error: "Give the project a name." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("projects")
    .update({ name, description, color: readColor(formData) })
    .eq("id", projectId);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function deleteProject(projectId: string) {
  const supabase = await createClient();
  await supabase.from("projects").delete().eq("id", projectId);
  revalidatePath("/", "layout");
  redirect("/projects");
}
