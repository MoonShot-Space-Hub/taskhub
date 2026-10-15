"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/config";
import { THEME_COOKIE, THEMES } from "@/lib/theme";
import { createSessionClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Saves the language in a cookie and, when signed in, on the person's profile. */
export async function setLanguage(locale: string) {
  const parsed = z.enum(LOCALES).safeParse(locale);
  if (!parsed.success) return;

  (await cookies()).set(LOCALE_COOKIE, parsed.data, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
  });

  try {
    const supabase = await createSessionClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { data: me } = await supabase
        .from("employees")
        .select("id")
        .eq("auth_user_id", data.user.id)
        .maybeSingle<{ id: string }>();
      if (me) {
        await createServiceClient(me.id)
          .from("employees")
          .update({ language: parsed.data })
          .eq("id", me.id);
      }
    }
  } catch {
    // Not signed in or Supabase not configured (e.g. the design preview): the cookie is enough.
  }
  revalidatePath("/", "layout");
}

export async function setTheme(theme: string) {
  const parsed = z.enum(THEMES).safeParse(theme);
  if (!parsed.success) return;
  (await cookies()).set(THEME_COOKIE, parsed.data, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}
