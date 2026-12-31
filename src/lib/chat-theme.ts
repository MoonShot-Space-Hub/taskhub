import { z } from "zod";

/**
 * The chat's look (owner, 2026-12-18). One theme for the whole company, set only by
 * the Super Admin (Chat → theme button) and kept in `app_settings` ("chat_theme");
 * nobody else sees those choices. Since 2026-12-30 each person may pick their own skin
 * instead (chat list → ⋮ → Chat theme), kept in a cookie on that device. Everyone may put their own photo behind their chats
 * instead — kept on their own device only. Every colour and shape lives in globals.css
 * under `[data-skin="…"]` / `[data-bg="…"]`.
 */
export const CHAT_SKINS = ["soft", "whatsapp", "telegram", "instagram", "imessage"] as const;
export type ChatSkin = (typeof CHAT_SKINS)[number];

/** The "soft" theme's five backgrounds, from the owner's palette. */
export const CHAT_BGS = ["mist", "glow", "lavender", "teal", "dots"] as const;
export type ChatBg = (typeof CHAT_BGS)[number];

export const chatThemeSchema = z.object({
  skin: z.enum(CHAT_SKINS),
  bg: z.enum(CHAT_BGS),
});
export type ChatTheme = z.infer<typeof chatThemeSchema>;

/** Until the Super Admin picks one: Soft on Soft Mist (owner, 2026-12-18). */
export const DEFAULT_CHAT_THEME: ChatTheme = { skin: "soft", bg: "mist" };

/** The saved company theme, or the default when nothing (or something broken) is saved. */
export function readChatTheme(value: unknown): ChatTheme {
  const parsed = chatThemeSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_CHAT_THEME;
}

/** My own theme on this device; no cookie = the company's. */
export const MY_CHAT_SKIN_COOKIE = "taskhub_chat_skin";

export function readChatSkin(value: unknown): ChatSkin | null {
  return (CHAT_SKINS as readonly unknown[]).includes(value) ? (value as ChatSkin) : null;
}

/** How many photos of a bundle are shown before "+N", and in how many columns. */
export function photoGridOf(skin: ChatSkin): { shown: number; cols: 2 | 3 } {
  return skin === "whatsapp" || skin === "telegram" ? { shown: 4, cols: 2 } : { shown: 6, cols: 3 };
}
