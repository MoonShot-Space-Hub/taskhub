"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { MY_CHAT_SKIN_COOKIE, readChatSkin } from "@/lib/chat-theme";
import { getCurrentEmployee } from "@/lib/session";
import { saveChatTheme } from "@/server/chat-theme";

/** Chat → theme button, Super Admin only: the chat theme for everyone. */
export async function setChatThemeAction(raw: unknown) {
  const me = await getCurrentEmployee();
  const result = await saveChatTheme(me, raw);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}

/** Chat list → ⋮ → Chat theme: my own theme on this device; null = the company's. */
export async function setMyChatSkinAction(raw: unknown) {
  await getCurrentEmployee();
  const skin = readChatSkin(raw);
  if (raw !== null && !skin) return { ok: false as const };
  const jar = await cookies();
  if (skin) {
    jar.set(MY_CHAT_SKIN_COOKIE, skin, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  } else jar.delete(MY_CHAT_SKIN_COOKIE);
  revalidatePath("/messages", "layout");
  return { ok: true as const };
}
