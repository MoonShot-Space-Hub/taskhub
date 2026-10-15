import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { createSessionClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/site-url";

/**
 * Where Google sign-in and emailed sign-in links come back to. Finishes the sign-in,
 * links the Supabase user to the employee with the same email (first sign-in), and
 * turns away anyone who is not an active employee. Uses only the signed-in session:
 * the database function link_me_to_employee() does the linking.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createSessionClient();
  let failure: string | null = "missing code";
  if (code) {
    failure = (await supabase.auth.exchangeCodeForSession(code)).error?.message ?? null;
  } else if (tokenHash && type) {
    failure =
      (await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error?.message ?? null;
  }
  if (failure) {
    console.error("Sign-in callback failed:", failure);
    return NextResponse.redirect(new URL("/sign-in?error=link", request.url));
  }

  const { data } = await supabase.auth.getUser();
  const email = data.user?.email?.toLowerCase() ?? "";

  const { data: employeeId, error } = await supabase.rpc("link_me_to_employee");
  if (error) console.error("Linking employee failed:", error.message);

  if (!employeeId) {
    await supabase.auth.signOut();
    const url = new URL("/not-allowed", request.url);
    if (email) url.searchParams.set("email", email);
    return NextResponse.redirect(url);
  }

  const { data: me } = await supabase
    .from("employees")
    .select("language")
    .eq("id", employeeId as string)
    .maybeSingle<{ language: string }>();

  const response = NextResponse.redirect(new URL(next, request.url));
  if (isLocale(me?.language)) {
    response.cookies.set(LOCALE_COOKIE, me.language, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }
  return response;
}
