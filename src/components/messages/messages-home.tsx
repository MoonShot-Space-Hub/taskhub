"use client";

import { MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * The right-side placeholder shown at bare "/messages" (no conversation picked).
 * On a computer (the list and the open chat sit side by side — messages-shell.tsx's
 * own "lg" breakpoint), this quietly opens MV Announcements instead, if the person has
 * access to it (owner, 2026-12-03). On a phone, "/messages" with no id shows only the
 * list (messages-shell.tsx hides this placeholder entirely there already) — nothing
 * should auto-navigate away from that list, so this effect never fires below "lg".
 * A direct link, a notification or a deep link always lands on "/messages/<id>"
 * straight away and never renders this component at all, so those are never
 * overridden by this redirect.
 */
export function MessagesHome({
  announcementId,
  pickChatHeading,
  pickChatText,
}: {
  announcementId: string | null;
  pickChatHeading: string;
  pickChatText: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!announcementId) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    router.replace(`/messages/${announcementId}`);
  }, [announcementId, router]);

  // Only ever shown below the 1024px breakpoint above (a wider screen is redirected
  // straight to MV Announcements) — but on the sizes in between "phone" and "real
  // desktop" this was a near-empty dashed box in a lot of leftover space (owner,
  // 2026-12-11: "there is big space"). A bigger glass hero card — the same frosted
  // look (owner, same day: "add liquid glass... real glassey effect") — fills that
  // space on purpose instead of leaving it looking unfinished.
  return (
    <div className="flex h-[calc(100dvh-8.5rem)] items-center justify-center lg:h-full">
      <div className="glass flex max-w-xs animate-fade-in flex-col items-center gap-4 rounded-3xl border border-line px-10 py-12 text-center">
        <span
          className="flex size-16 items-center justify-center rounded-2xl"
          style={{ backgroundColor: "color-mix(in srgb, var(--surface) 78%, var(--focus) 22%)" }}
          aria-hidden
        >
          <MessageCircle className="size-8" style={{ color: "var(--focus)" }} />
        </span>
        <div>
          <p className="text-lg font-semibold">{pickChatHeading}</p>
          <p className="mt-1 text-sm text-muted">{pickChatText}</p>
        </div>
      </div>
    </div>
  );
}
