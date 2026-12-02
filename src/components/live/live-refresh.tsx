"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isRelevant } from "@/lib/live-relevance";
import { isUserIdle } from "@/lib/user-activity";
import { createBrowserSupabase } from "@/lib/supabase/client";

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
/** Wait this long after a change (a burst of changes → one reload). */
const SETTLE_MS = 700;
/** At most one live reload this often. */
const MIN_GAP_MS = 5_000;

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * Keeps every screen up to date without pressing refresh:
 * - live: a task, approval, message, meeting invite or alert that this person may see
 *   changes → the screen reloads its data quietly (once for a burst, at most every 5 s),
 *   but only if this screen shows it (see `isRelevant`); otherwise it is marked stale;
 * - coming back to the app (unlocked phone, switched from WhatsApp) or back online →
 *   reload if anything may have changed;
 * - shows "No internet" while offline, and "New version – tap to update" after a deploy.
 */
export function LiveRefresh({ meId }: { meId: string }) {
  const t = useTranslations("live");
  const router = useRouter();
  const offline = !useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [newVersion, setNewVersion] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stale = useRef(false);
  const lastRefresh = useRef(0);

  const pathname = usePathname();
  const pathRef = useRef(pathname);

  const refresh = useCallback(() => {
    // Hidden, or nobody has touched it for 5 minutes (a screen left open on a desk):
    // don't re-render on the Worker for every change anywhere in the company — mark it
    // stale and catch up on return / the first tap (PollRefresh does that).
    if (document.visibilityState !== "visible" || isUserIdle()) {
      stale.current = true;
      return;
    }
    if (timer.current) return; // one is already on its way
    const wait = Math.max(SETTLE_MS, lastRefresh.current + MIN_GAP_MS - Date.now());
    timer.current = setTimeout(() => {
      timer.current = null;
      stale.current = false;
      lastRefresh.current = Date.now();
      router.refresh();
    }, wait);
  }, [router]);

  // Opened another screen while something changed → catch up there.
  useEffect(() => {
    pathRef.current = pathname;
    if (stale.current) refresh();
  }, [pathname, refresh]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Live changes (Row Level Security: only rows this person may read arrive).
  useEffect(() => {
    const on = (table: string) => (payload: { new?: Record<string, unknown> }) => {
      const conversationId = (payload.new?.conversation_id as string | undefined) ?? null;
      if (isRelevant(pathRef.current, { table, conversationId })) refresh();
      else stale.current = true;
    };
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel(`live:${meId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, on("tasks"))
      .on("postgres_changes", { event: "*", schema: "public", table: "approvals" }, on("approvals"))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tool_access" },
        on("tool_access"),
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        on("messages"),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "meeting_attendees",
          filter: `employee_id=eq.${meId}`,
        },
        on("meeting_attendees"),
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `employee_id=eq.${meId}`,
        },
        on("notifications"),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meId, refresh]);

  // Back to the app / back online / new version.
  useEffect(() => {
    // At most once per 10 minutes, and never from a hidden tab (it used to also run on
    // every switch back to the app — two requests each time).
    let lastVersionCheck = 0;
    const checkVersion = async () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastVersionCheck < 10 * 60_000) return;
      lastVersionCheck = Date.now();
      void navigator.serviceWorker
        ?.getRegistration()
        .then((r) => r?.update())
        .catch(() => {});
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { id } = (await res.json()) as { id?: string };
        if (id && BUILD_ID !== "dev" && id !== BUILD_ID) setNewVersion(true);
      } catch {
        // offline: try next time
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (stale.current || Date.now() - lastRefresh.current > 30_000) refresh();
      void checkVersion();
    };
    const onOnline = () => refresh();

    lastRefresh.current = Date.now();
    void checkVersion();
    const versionTimer = setInterval(() => void checkVersion(), 10 * 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(versionTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [refresh]);

  if (!offline && !newVersion) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
      {offline ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-full bg-text px-4 py-2 text-sm font-semibold text-paper shadow-lg"
        >
          <WifiOff className="size-4" aria-hidden />
          {t("offline")}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground shadow-lg"
        >
          <RefreshCw className="size-4" aria-hidden />
          {t("newVersion")}
        </button>
      )}
    </div>
  );
}
