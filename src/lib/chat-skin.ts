"use client";

import { useSyncExternalStore } from "react";

/**
 * The open chat's look (owner, 2026-12-18): four themes to try side by side, picked
 * from the chat header and remembered on this device only. "soft" is the owner's own
 * reference screenshot (pastel wash, see-through messages, photos without frames);
 * the other three follow WhatsApp, Telegram and Instagram. Every colour and shape
 * lives in globals.css under `[data-skin="…"]` — this file only stores the choice.
 */
export const CHAT_SKINS = ["soft", "whatsapp", "telegram", "instagram"] as const;
export type ChatSkin = (typeof CHAT_SKINS)[number];

const KEY = "mv-chat-skin";
const EVENT = "mv-chat-skin-change";

function read(): ChatSkin {
  try {
    const v = localStorage.getItem(KEY);
    return (CHAT_SKINS as readonly string[]).includes(v ?? "") ? (v as ChatSkin) : "soft";
  } catch {
    return "soft";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useChatSkin(): ChatSkin {
  return useSyncExternalStore(subscribe, read, () => "soft");
}

export function setChatSkin(skin: ChatSkin) {
  try {
    localStorage.setItem(KEY, skin);
  } catch {
    // Private mode: the choice just doesn't stick.
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * The background behind a "soft" chat (owner, 2026-12-18): five options from the
 * owner's palette (Alabaster, Half Baked, Hoki, Crayola, Lavender, Classic Rose), each
 * with messages on solid bubbles so they stay easy to read. Kept on this device only.
 */
export const CHAT_BGS = ["mist", "glow", "lavender", "teal", "dots"] as const;
export type ChatBg = (typeof CHAT_BGS)[number];

const BG_KEY = "mv-chat-bg";

function readBg(): ChatBg {
  try {
    const v = localStorage.getItem(BG_KEY);
    return (CHAT_BGS as readonly string[]).includes(v ?? "") ? (v as ChatBg) : "dots";
  } catch {
    return "dots";
  }
}

export function useChatBg(): ChatBg {
  return useSyncExternalStore(subscribe, readBg, () => "dots");
}

export function setChatBg(bg: ChatBg) {
  try {
    localStorage.setItem(BG_KEY, bg);
  } catch {
    // Private mode: the choice just doesn't stick.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** How many photos of a bundle are shown before "+N", and in how many columns. */
export function photoGridOf(skin: ChatSkin): { shown: number; cols: 2 | 3 } {
  return skin === "whatsapp" || skin === "telegram" ? { shown: 4, cols: 2 } : { shown: 6, cols: 3 };
}
