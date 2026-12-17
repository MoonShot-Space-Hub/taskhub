/**
 * Half-typed messages, kept per chat on this device like WhatsApp: the open chat
 * saves them (chat-view.tsx) and the chat list shows "Draft: …" (conversation-list.tsx).
 */
export const DRAFT_PREFIX = "mv-chat-draft:";
/** Fired on this page when a draft changes (the `storage` event only reaches other tabs). */
export const DRAFT_EVENT = "mv-chat-draft";

/** Every saved draft on this device, as one string (stable for useSyncExternalStore). */
export function readDraftsSnapshot(): string {
  const drafts: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(DRAFT_PREFIX)) {
      drafts[key.slice(DRAFT_PREFIX.length)] = window.localStorage.getItem(key) ?? "";
    }
  }
  return JSON.stringify(drafts);
}

export function subscribeDrafts(onChange: () => void) {
  window.addEventListener(DRAFT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DRAFT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
