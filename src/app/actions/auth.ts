"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSessionClient } from "@/lib/supabase/server";
import { safeNextPath, siteUrl } from "@/lib/site-url";

export type LinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | {
      status: "error";
      error:
        | "invalidEmail"
        | "notOnTeamList"
        | "tooManyEmails"
        | "serverSetup"
        | "emailNotSent"
        | "generic";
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

  // The team-list check uses only the public key (database function), so sign-in keeps
  // working even if the server's secret key is missing.
  const supabase = await createSessionClient();
  const { data: allowed, error: lookupError } = await supabase.rpc("is_active_employee_email", {
    p_email: email,
  });
  if (lookupError) {
    console.error("Team list lookup failed:", lookupError.message);
    return { status: "error", error: "serverSetup" };
  }
  if (!allowed) return { status: "error", error: "notOnTeamList" };

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: callbackUrl(await siteUrl(), next), shouldCreateUser: true },
  });
  if (error) {
    console.error("Sign-in email failed:", error.status, error.code, error.message);
    if (error.status === 429) return { status: "error", error: "tooManyEmails" };
    return { status: "error", error: "emailNotSent" };
  }
  return { status: "sent", email };
}

export async function signOut() {
  const supabase = await createSessionClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
