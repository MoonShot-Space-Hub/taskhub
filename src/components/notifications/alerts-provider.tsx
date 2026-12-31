"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BellIcon } from "@/components/layout/nav-icons";
import { markDeliveredAction } from "@/app/(app)/messages/actions";
import { playAlertSound, unlockAlertSound } from "@/lib/alert-sound";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const Ctx = createContext(0);

/**
 * Keeps the bell count live (Supabase Realtime, own rows only through Row Level
 * Security), shows a small pop-up when something new arrives while the app is open,
 * plays a short sound for a new alert or a personal chat message (src/lib/alert-sound.ts —
 * not for a muted chat), puts the count on the app icon, and registers the service worker that
 * receives phone alerts.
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

  useEffect(() => unlockAlertSound(), []);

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
    // Chats I have muted make no sound. Read my own membership row (RLS) once a minute
    // at most per chat, only when a message from someone else actually arrives.
    const mutedCache = new Map<string, { muted: boolean; at: number }>();
    const isMuted = async (conversationId: string) => {
      const hit = mutedCache.get(conversationId);
      if (hit && Date.now() - hit.at < 60_000) return hit.muted;
      const { data } = await supabase
        .from("conversation_members")
        .select("muted_until")
        .eq("conversation_id", conversationId)
        .eq("employee_id", meId)
        .is("left_at", null)
        .maybeSingle();
      const until = (data as { muted_until?: string | null } | null)?.muted_until;
      const muted = Boolean(until && new Date(until).getTime() > Date.now());
      mutedCache.set(conversationId, { muted, at: Date.now() });
      return muted;
    };
    const recount = async () => {
      const { count: fresh } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      if (typeof fresh === "number") setCount(fresh);
    };
    // Which chats ring in the app (same rule as phone alerts, src/server/messages.ts
    // alertChat): personal chats and announcements. A group message rings only when I am
    // @mentioned or replied to — those arrive as bell alerts above, with their own sound
    // and pop-up (owner, 2026-12-16: "if someone mentions someone else why am I seeing
    // their notification"). Kinds and names are read once and kept.
    const chatKinds = new Map<string, string>();
    const kindOf = async (conversationId: string) => {
      const hit = chatKinds.get(conversationId);
      if (hit) return hit;
      const { data } = await supabase
        .from("conversations")
        .select("kind")
        .eq("id", conversationId)
        .maybeSingle();
      const kind = (data as { kind?: string } | null)?.kind ?? "";
      if (kind) chatKinds.set(conversationId, kind);
      return kind;
    };
    const names = new Map<string, string>();
    const nameOf = async (employeeId: string) => {
      const hit = names.get(employeeId);
      if (hit) return hit;
      const { data } = await supabase
        .from("employees")
        .select("name")
        .eq("id", employeeId)
        .maybeSingle();
      const name = (data as { name?: string } | null)?.name ?? "";
      if (name) names.set(employeeId, name);
      return name;
    };
    const onChatMessage = async (m: {
      conversation_id: string;
      sender_id: string;
      body?: string | null;
      kind?: string | null;
    }) => {
      const [kind, muted] = await Promise.all([
        kindOf(m.conversation_id),
        isMuted(m.conversation_id),
      ]);
      if (muted || (kind !== "dm" && kind !== "announcement")) return;
      playAlertSound();
      // A personal message while I am somewhere else in the app (not in that chat): a
      // small pop-up too, like WhatsApp Web. Hidden tabs get the phone/desktop alert.
      const here = window.location.pathname === `/messages/${m.conversation_id}`;
      if (kind !== "dm" || here || document.visibilityState !== "visible") return;
      const from = await nameOf(m.sender_id);
      const text = m.kind === "text" && m.body ? m.body.slice(0, 140) : t("newMessage");
      toast(from || t("newMessage"), {
        description: text,
        action: {
          label: t("open"),
          onClick: () => router.push(`/messages/${m.conversation_id}`),
        },
      });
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
          playAlertSound();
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
          const m = payload.new as {
            conversation_id?: string;
            sender_id?: string | null;
            body?: string | null;
            kind?: string | null;
          };
          if (m.conversation_id && m.sender_id && m.sender_id !== meId) {
            void markDeliveredAction(m.conversation_id);
            if (m.kind !== "system") {
              void onChatMessage({
                conversation_id: m.conversation_id,
                sender_id: m.sender_id,
                body: m.body,
                kind: m.kind,
              });
            }
          }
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
      <BellIcon className="size-5" aria-hidden />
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
