import "server-only";

import { readChatTheme, chatThemeSchema, type ChatTheme } from "@/lib/chat-theme";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";

const KEY = "chat_theme";

/** The company's chat theme (every signed-in person may read app settings). */
export async function loadChatTheme(): Promise<ChatTheme> {
  const supabase = await createSessionClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", KEY).maybeSingle();
  return readChatTheme(data?.value);
}

/** Only the Super Admin changes it; everyone sees the change (owner, 2026-12-18). */
export async function saveChatTheme(me: CurrentEmployee, raw: unknown) {
  if (!me.active || me.accessLevel !== "SUPER_ADMIN") return { ok: false as const };
  const parsed = chatThemeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false as const };
  const { error } = await createServiceClient(me.id).from("app_settings").upsert(
    {
      key: KEY,
      value: parsed.data,
      description: "Chat theme for everyone (set by the Super Admin)",
      updated_by: me.id,
    },
    { onConflict: "key" },
  );
  return { ok: !error };
}
