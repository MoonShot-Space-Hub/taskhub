"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { safeNextPath, siteUrl } from "@/lib/site-url";

export type LinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | {
      status: "error";
      error: "invalidEmail" | "notOnTeamList" | "tooManyEmails" | "serverSetup" | "generic";
    };

function callbackUrl(base: string, next: string) {
  const url = new URL("/auth/callback", base);
  if (next !== "/") url.searchParams.set("next", next);
  return url.toString();
}

/** Button 1: "Continue with Google". */
export async function signInWithGoogle(formData: FormData) {
  const next = safeNextPath(String(formData.get("next") ?? ""));
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl(await siteUrl(), next),
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) redirect("/sign-in?error=link");
  redirect(data.url);
}

/** Button 2: "Email me a sign-in link". Only people on the team list get a link. */
export async function sendSignInLink(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const parsed = z.email().safeParse(
    String(formData.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  if (!parsed.success) return { status: "error", error: "invalidEmail" };
  const email = parsed.data;
  const next = safeNextPath(String(formData.get("next") ?? ""));

  let employee: { id: string } | null = null;
  try {
    const result = await createServiceClient(null)
      .from("employees")
      .select("id")
      .eq("email", email)
      .eq("active", true)
      .maybeSingle<{ id: string }>();
    if (result.error) throw new Error(result.error.message);
    employee = result.data;
  } catch (error) {
    // Usually a missing or wrong SUPABASE_SECRET_KEY on the server — not the person's fault.
    console.error("Team list lookup failed:", error instanceof Error ? error.message : error);
    return { status: "error", error: "serverSetup" };
  }
  if (!employee) return { status: "error", error: "notOnTeamList" };

  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: callbackUrl(await siteUrl(), next), shouldCreateUser: true },
  });
  if (error) {
    return {
      status: "error",
      error: error.status === 429 ? "tooManyEmails" : "generic",
    };
  }
  return { status: "sent", email };
}

export async function signOut() {
  const supabase = await createSessionClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
