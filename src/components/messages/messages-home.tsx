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
  pickChatText,
}: {
  announcementId: string | null;
  pickChatText: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!announcementId) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    router.replace(`/messages/${announcementId}`);
  }, [announcementId, router]);

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line text-muted lg:h-full">
      <MessageCircle className="size-10" aria-hidden />
      <p>{pickChatText}</p>
    </div>
  );
}
