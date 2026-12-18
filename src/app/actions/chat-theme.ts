"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/session";
import { saveChatTheme } from "@/server/chat-theme";

/** Chat → theme button, Super Admin only: the chat theme for everyone. */
export async function setChatThemeAction(raw: unknown) {
  const me = await getCurrentEmployee();
  const result = await saveChatTheme(me, raw);
  if (result.ok) revalidatePath("/messages", "layout");
  return result;
}
