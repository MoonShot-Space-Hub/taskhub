"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { markDeliveredAction } from "@/app/(app)/messages/actions";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const Ctx = createContext(0);

/**
 * Keeps the bell count live (Supabase Realtime, own rows only through Row Level
 * Security), shows a small pop-up when something new arrives while the app is open,
 * puts the count on the app icon, and registers the service worker that receives
 * phone alerts.
 */
export function AlertsProvider({
  meId,
  initialCount,
  chatUnread = 0,
  children,
}: {
  meId: string;
  initialCount: number;
  /** Unread chat messages: they are not bell items, but belong on the app icon too. */
  chatUnread?: number;
  children: ReactNode;
}) {
  const t = useTranslations("alerts");
  const router = useRouter();
  const [count, setCount] = useState(initialCount);

  // A new page load from the server knows the true number.
  const [seen, setSeen] = useState(initialCount);
  if (seen !== initialCount) {
    setSeen(initialCount);
    setCount(initialCount);
  }

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const total = count + chatUnread;
    if (total > 0) nav.setAppBadge?.(total).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [count, chatUnread]);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    const recount = async () => {
      const { count: fresh } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      if (typeof fresh === "number") setCount(fresh);
    };
    const channel = supabase
      .channel(`bell:${meId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `employee_id=eq.${meId}`,
        },
        (payload) => {
          const n = payload.new as { title: string; body: string; link: string };
          setCount((c) => c + 1);
          toast(n.title, {
            description: n.body || undefined,
            action: n.link ? { label: t("open"), onClick: () => router.push(n.link) } : undefined,
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `employee_id=eq.${meId}`,
        },
        () => void recount(),
      )
      .on(
        "postgres_changes",
        // No conversation_id filter here on purpose: Row Level Security already scopes
        // this broadcast to only the conversations this employee belongs to (same
        // policy the open chat's own messages subscription relies on), so this one
        // mounted-once channel is what acknowledges "delivered" (src/server/messages.ts
        // markDelivered) for a chat that isn't the one currently open — a genuine signal
        // that this employee's own live connection just received the message, never
        // presence or a timer. The open chat itself acks the same way, directly, in
        // chat-view.tsx; both call the same forward-only-guarded server action, so
        // either firing (or both) is harmless.
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const m = payload.new as { conversation_id?: string; sender_id?: string | null };
          if (m.conversation_id && m.sender_id !== meId)
            void markDeliveredAction(m.conversation_id);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meId, router, t]);

  return <Ctx value={count}>{children}</Ctx>;
}

export function useBellCount() {
  return use(Ctx);
}

/** Bell button with the number of new alerts (also read aloud, not colour alone). */
export function BellLink({ className }: { className?: string }) {
  const t = useTranslations("alerts");
  const count = useBellCount();
  return (
    <Link
      href="/notifications"
      className={cn(
        "relative inline-flex size-12 items-center justify-center rounded-full border border-line bg-surface text-text hover:bg-sunken",
        className,
      )}
      aria-label={count > 0 ? t("bellWithCount", { count }) : t("title")}
    >
      <Bell className="size-5" aria-hidden />
      {count > 0 && (
        <span
          className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-red px-1.5 text-xs leading-5 font-bold text-white"
          aria-hidden
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
