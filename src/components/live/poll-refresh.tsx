"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { isUserIdle } from "@/lib/user-activity";

/** How often an open screen fetches fresh counts (owner, 2026-11-13: every 45 seconds). */
const POLL_MS = 45_000;
/** Messages screens refresh faster (owner, 2026-11-17), so the chat list stays current. */
const MESSAGES_POLL_MS = 15_000;
/**
 * A screen nobody has touched for 5 minutes (left open on a desk) reloads only this
 * often. Live updates still reload it at once when something relevant changes, and
 * the first tap reloads it straight away — so nothing is missed, but an unattended
 * screen no longer re-renders on the Worker every 15–45 s all day.
 */
const IDLE_POLL_MS = 5 * 60_000;

/**
 * Safety net next to live updates: while the app is open on screen, the page quietly
 * reloads its data (every 15 s on Messages, 45 s elsewhere; every 5 min when nobody has
 * touched it for a while), so the bell, unread counts and lists never stay stale (e.g. an
 * alert already read on another device). Nothing happens in a hidden tab.
 */
export function PollRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const onMessages = pathname.startsWith("/messages");
  // Recordings: no timed reloads — each one re-made the audio links, so players
  // restarted and the page looked like it kept refreshing (owner, 2026-12-18).
  const paused = pathname.startsWith("/recordings");
  useEffect(() => {
    if (paused) return;
    const every = onMessages ? MESSAGES_POLL_MS : POLL_MS;
    let last = Date.now();
    let wasIdle = false;
    const reload = () => {
      last = Date.now();
      router.refresh();
    };
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const idle = isUserIdle();
      if (idle) {
        wasIdle = true;
        if (Date.now() - last >= IDLE_POLL_MS) reload();
      } else if (wasIdle || Date.now() - last >= every) {
        // Back from idle → catch up at once; otherwise the normal pace.
        wasIdle = false;
        reload();
      }
    }, 5_000);
    return () => clearInterval(id);
  }, [router, onMessages, paused]);
  return null;
}
