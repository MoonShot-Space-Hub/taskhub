import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/site-url";

/**
 * Where Google sign-in and emailed sign-in links come back to. Finishes the sign-in,
 * links the Supabase user to the employee with the same email (first sign-in), and
 * turns away anyone who is not an active employee.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createSessionClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }
  if (!ok) {
    return NextResponse.redirect(new URL("/sign-in?error=link", request.url));
  }

  const { data } = await supabase.auth.getUser();
  const user = data.user;
  const email = user?.email?.toLowerCase() ?? "";

  const admin = createServiceClient(null);
  let employee: { id: string; language: string } | null = null;
  if (user && email) {
    await admin.rpc("link_auth_user", { p_user_id: user.id, p_email: email });
    const { data: row } = await admin
      .from("employees")
      .select("id, language")
      .eq("auth_user_id", user.id)
      .eq("active", true)
      .maybeSingle<{ id: string; language: string }>();
    employee = row;
  }

  if (!employee) {
    await supabase.auth.signOut();
    const url = new URL("/not-allowed", request.url);
    if (email) url.searchParams.set("email", email);
    return NextResponse.redirect(url);
  }

  await admin
    .from("employees")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", employee.id);

  const response = NextResponse.redirect(new URL(next, request.url));
  if (isLocale(employee.language)) {
    response.cookies.set(LOCALE_COOKIE, employee.language, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }
  return response;
}
