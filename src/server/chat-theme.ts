import "server-only";

import { cookies } from "next/headers";
import {
  chatThemeSchema,
  MY_CHAT_SKIN_COOKIE,
  readChatSkin,
  readChatTheme,
  type ChatSkin,
  type ChatTheme,
} from "@/lib/chat-theme";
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

/** The theme I picked for myself on this device, or null for the company's. */
export async function loadMyChatSkin(): Promise<ChatSkin | null> {
  return readChatSkin((await cookies()).get(MY_CHAT_SKIN_COOKIE)?.value);
}

/** What my open chat looks like: my own pick, else the company's. */
export async function loadMyChatTheme(): Promise<ChatTheme> {
  const [company, mine] = await Promise.all([loadChatTheme(), loadMyChatSkin()]);
  return mine ? { ...company, skin: mine } : company;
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
