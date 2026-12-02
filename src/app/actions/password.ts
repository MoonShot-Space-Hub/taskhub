"use server";

import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { MIN_PASSWORD_LENGTH } from "@/server/login-accounts";

export type ChangePasswordState =
  | { status: "idle" }
  | { status: "error"; error: "passwordTooShort" | "passwordsDiffer" | "samePassword" | "generic" };

/** The signed-in person chooses their own password (uses only their own session). */
export async function changeMyPassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const me = await getCurrentEmployee(); // must be signed in and on the team list
  // While a Super Admin is switched to someone, this session is still the Super
  // Admin's own: updateUser would change THEIR password and clear the other person's
  // "must change the starting password" flag. Never do that.
  if (me.actingSuperAdmin) return { status: "error", error: "generic" };
  const password = String(formData.get("password") ?? "");
  const again = String(formData.get("again") ?? "");
  if (password.length < MIN_PASSWORD_LENGTH) return { status: "error", error: "passwordTooShort" };
  if (password !== again) return { status: "error", error: "passwordsDiffer" };

  const supabase = await createSessionClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("Changing password failed:", error.code, error.message);
    return {
      status: "error",
      error: error.code === "same_password" ? "samePassword" : "generic",
    };
  }
  await supabase.rpc("password_changed_by_me");
  redirect("/?password=changed");
}
