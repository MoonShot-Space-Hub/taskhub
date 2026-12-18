"use client";

import { useSyncExternalStore } from "react";

export * from "./chat-theme";

// --- My own chat photo (this device only) -------------------------------------------

const PHOTO_KEY = "mv-chat-photo";
const EVENT = "mv-chat-photo-change";

function readPhoto(): string | null {
  try {
    return localStorage.getItem(PHOTO_KEY);
  } catch {
    return null;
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

/** My own photo behind every chat, as a data: address, or null. */
export function useMyChatPhoto(): string | null {
  return useSyncExternalStore(subscribe, readPhoto, () => null);
}

/** Saves (or with null, removes) my photo. False when the device has no room for it. */
export function setMyChatPhoto(dataUrl: string | null): boolean {
  try {
    if (dataUrl) localStorage.setItem(PHOTO_KEY, dataUrl);
    else localStorage.removeItem(PHOTO_KEY);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
}

/** Shrinks a picked photo to at most 1600px on its long side, as a JPEG, so it fits
 *  in the browser's storage (about 200–400 KB). */
export async function shrinkChatPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}
