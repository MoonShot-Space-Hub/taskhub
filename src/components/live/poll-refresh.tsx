"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/** How often an open screen fetches fresh counts (owner, 2026-11-13: every 45 seconds). */
const POLL_MS = 45_000;
/** Messages screens refresh faster (owner, 2026-11-17), so the chat list stays current. */
const MESSAGES_POLL_MS = 15_000;

/**
 * Safety net next to live updates: while the app is open on screen, the page quietly
 * reloads its data (every 15 s on Messages, 45 s elsewhere), so the bell, unread counts
 * and lists never stay stale (e.g. an alert already read on another device). Nothing
 * happens in a hidden tab. An open chat also fetches its own newest messages every second.
 */
export function PollRefresh() {
  const router = useRouter();
  const onMessages = usePathname().startsWith("/messages");
  useEffect(() => {
    const id = setInterval(
      () => {
        if (document.visibilityState === "visible") router.refresh();
      },
      onMessages ? MESSAGES_POLL_MS : POLL_MS,
    );
    return () => clearInterval(id);
  }, [router, onMessages]);
  return null;
}
