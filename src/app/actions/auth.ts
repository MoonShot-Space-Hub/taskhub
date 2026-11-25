"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { createSessionClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/site-url";

export type SignInState =
  | { status: "idle" }
  | {
      status: "error";
      error: "invalidEmail" | "wrongPassword" | "notOnTeamList" | "tooManyTries" | "generic";
    };

/**
 * Sign in with the email and password an admin gave the person (owner's decision,
 * 2026-10-15). Only active people on the team list get in.
 */
export async function signInWithPassword(
  _prev: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = z.email().safeParse(
    String(formData.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  const password = String(formData.get("password") ?? "");
  if (!email.success) return { status: "error", error: "invalidEmail" };
  if (!password) return { status: "error", error: "wrongPassword" };
  const next = safeNextPath(String(formData.get("next") ?? ""));

  const supabase = await createSessionClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password });
  if (error) {
    console.error("Sign-in failed:", error.status, error.code);
    if (error.status === 429) return { status: "error", error: "tooManyTries" };
    if (error.status === 400) return { status: "error", error: "wrongPassword" };
    return { status: "error", error: "generic" };
  }

  // Links the account to the team list on first sign-in; null = not (or no longer) allowed.
  const { data: employeeId, error: linkError } = await supabase.rpc("link_me_to_employee");
  if (linkError) {
    console.error("Sign-in: link_me_to_employee failed:", linkError.code, linkError.message);
    await supabase.auth.signOut();
    return { status: "error", error: "generic" };
  }
  if (!employeeId) {
    await supabase.auth.signOut();
    return { status: "error", error: "notOnTeamList" };
  }

  const { data: me } = await supabase
    .from("employees")
    .select("language")
    .eq("id", employeeId as string)
    .maybeSingle<{ language: string }>();
  if (isLocale(me?.language)) {
    (await cookies()).set(LOCALE_COOKIE, me.language, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  redirect(next);
}

export async function signOut() {
  const supabase = await createSessionClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
