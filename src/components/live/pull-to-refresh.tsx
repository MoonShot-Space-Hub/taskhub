"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";

const TRIGGER = 70; // px to pull before letting go refreshes

/** Is the touch inside something that is itself scrolled down (e.g. a chat)? */
function insideScrolled(target: EventTarget | null) {
  for (let el = target as HTMLElement | null; el; el = el.parentElement) {
    if (el.dataset?.noPull !== undefined || el.getAttribute?.("role") === "dialog") return true;
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/** Phones: pull the page down from the top to reload it, like WhatsApp / Instagram. */
export function PullToRefresh() {
  const t = useTranslations("live");
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, startTransition] = useTransition();
  const start = useRef<number | null>(null);
  const pulled = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      start.current =
        window.scrollY <= 0 && e.touches.length === 1 && !insideScrolled(e.target)
          ? e.touches[0]!.clientY
          : null;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null) return;
      const distance = e.touches[0]!.clientY - start.current;
      pulled.current = distance > 0 ? Math.min(distance * 0.5, 110) : 0;
      setPull(pulled.current);
    };
    const onEnd = () => {
      if (start.current === null) return;
      start.current = null;
      if (pulled.current >= TRIGGER) startTransition(() => router.refresh());
      pulled.current = 0;
      setPull(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  const visible = pull > 10 || refreshing;
  if (!visible) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center lg:hidden"
      style={{ transform: `translateY(${refreshing ? 56 : pull}px)` }}
      role="status"
      aria-live="polite"
    >
      <span className="flex size-10 items-center justify-center rounded-full border border-line bg-surface shadow-md">
        <RefreshCw
          className={cn("size-5 text-ink", refreshing && "animate-spin")}
          style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
          aria-hidden
        />
        <span className="sr-only">{refreshing ? t("refreshing") : t("pullToRefresh")}</span>
      </span>
    </div>
  );
}
