"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * A plain DM, group or team chat's empty-state card — same lifted-card language as
 * AnnouncementWelcome, but reusing each kind's own avatar colours (ConversationAvatar's
 * --avatar-personal-bg/fg and --avatar-group-bg/fg tokens) instead of announcements'
 * dedicated teal, so the card always matches the chat it's in.
 */
export function EmptyChatState({
  kind,
}: {
  kind: "dm" | "group" | "team" | "assistant" | "announcement";
}) {
  const t = useTranslations("messages");
  const personal = kind === "dm" || kind === "assistant";
  return (
    <div className="mx-auto mt-6 flex max-w-xs animate-fade-in flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-8 text-center shadow-lg">
      <span
        className="flex size-14 items-center justify-center rounded-2xl"
        style={{
          backgroundColor: personal ? "var(--avatar-personal-bg)" : "var(--avatar-group-bg)",
        }}
        aria-hidden
      >
        <MessageCircle
          className="size-7"
          style={{ color: personal ? "var(--avatar-personal-fg)" : "var(--avatar-group-fg)" }}
        />
      </span>
      <p className="text-sm text-muted">{t("empty")}</p>
    </div>
  );
}
