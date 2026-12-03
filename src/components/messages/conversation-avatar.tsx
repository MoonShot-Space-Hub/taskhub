"use client";

import { Megaphone, UserRound, Users } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

type ConversationKind = "dm" | "group" | "team" | "announcement" | "assistant";

/**
 * One avatar, reused everywhere a conversation or a person shows a circular picture:
 * the chat list, a chat's own header, and the bigger profile-style header on group/
 * contact info (owner, 2026-12-03). Same two default looks as the chat themes
 * (PR #190) — Premium Teal for anything group-like, Ocean Blue for a one-to-one DM —
 * reusing those exact colours as new --avatar-* tokens in globals.css rather than the
 * --bubble-mine/--wa-green tokens directly, since those only exist inside an open
 * chat's own [data-chat-theme] subtree and this avatar also renders in the
 * conversation list, outside it.
 *
 * Falls back to the icon design whenever there's no uploaded image to show, or the
 * image fails to load (onError). A one-to-one chat has no profile-picture upload of
 * its own in this app today, so `photoUrl` is always null for "dm" — passing one
 * through still works unchanged if that's ever added later.
 */
export function ConversationAvatar({
  kind,
  photoUrl,
  size = 44,
  className,
}: {
  kind: ConversationKind;
  photoUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // Reset the fallback whenever a new photo comes in — group-info.tsx's own photo
  // upload replaces `photoFileId` on an already-mounted avatar, so this needs to try
  // the new image rather than keep showing a previous failure. The documented
  // "adjust state during rendering" pattern (react.dev), not an effect.
  const [checkedUrl, setCheckedUrl] = useState(photoUrl);
  if (checkedUrl !== photoUrl) {
    setCheckedUrl(photoUrl);
    setFailed(false);
  }
  const isPersonal = kind === "dm" || kind === "assistant";
  const Icon = kind === "announcement" ? Megaphone : isPersonal ? UserRound : Users;
  const iconSize = Math.round(size / 2);

  if (photoUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        // A same-origin image that 404s can finish loading before React hydrates and
        // attaches the onError prop below (the native error event fires first) — this
        // ref callback runs as soon as the node commits, so it catches that race too.
        ref={(el) => {
          if (el && el.complete && el.naturalWidth === 0) setFailed(true);
        }}
        src={photoUrl}
        alt=""
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover", className)}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-full", className)}
      style={{
        width: size,
        height: size,
        backgroundColor: isPersonal ? "var(--avatar-personal-bg)" : "var(--avatar-group-bg)",
      }}
      aria-hidden
    >
      <Icon
        style={{
          width: iconSize,
          height: iconSize,
          color: isPersonal ? "var(--avatar-personal-fg)" : "var(--avatar-group-fg)",
        }}
      />
    </span>
  );
}
