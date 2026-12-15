"use client";

import { Megaphone, UserRound, Users } from "lucide-react";
import { useState } from "react";
import { usePersonPhoto } from "@/components/people-photos-provider";
import { seedColorIndex } from "@/lib/color-seed";
import { cn } from "@/lib/utils";

export { seedColorIndex };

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
 * image fails to load (onError). For a person (a "dm"), pass `personId`: their own
 * profile photo (owner, 2026-12-15) is looked up from `PeoplePhotosProvider`.
 *
 * `colorSeed` (owner: wants the chat list "more catchy, more colourful" — a plain chat
 * list reads as flat with every group the same teal) picks one of six colours,
 * deterministically, the same way senderColorVar (chat-view.tsx) already colours a
 * group chat's own sender names — so a group/team conversation's avatar is its own
 * colour everywhere it shows (list, header, group info), not just a single flat teal.
 * Announcements and DMs keep their own dedicated colour regardless of `colorSeed`,
 * since those are a deliberate, singular brand identity, not "one of many groups".
 */
export function ConversationAvatar({
  kind,
  photoUrl: givenUrl,
  personId,
  size = 44,
  className,
  colorSeed,
}: {
  kind: ConversationKind;
  photoUrl?: string | null;
  /** For a person: shows their own profile photo when they have one. */
  personId?: string | null;
  size?: number;
  className?: string;
  colorSeed?: string;
}) {
  const personPhoto = usePersonPhoto(personId);
  const photoUrl = givenUrl ?? personPhoto;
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
  const colored = !isPersonal && kind !== "announcement" && colorSeed;
  const colorIndex = colored ? seedColorIndex(colorSeed) : null;
  const Icon = kind === "announcement" ? Megaphone : isPersonal ? UserRound : Users;
  const iconSize = Math.round(size / 2);
  const bg = colorIndex
    ? `color-mix(in srgb, var(--surface) 80%, var(--chat-sender-${colorIndex}) 20%)`
    : isPersonal
      ? "var(--avatar-personal-bg)"
      : "var(--avatar-group-bg)";
  const fg = colorIndex
    ? `var(--chat-sender-${colorIndex})`
    : isPersonal
      ? "var(--avatar-personal-fg)"
      : "var(--avatar-group-fg)";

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
        backgroundColor: bg,
      }}
      aria-hidden
    >
      <Icon
        style={{
          width: iconSize,
          height: iconSize,
          color: fg,
        }}
      />
    </span>
  );
}
