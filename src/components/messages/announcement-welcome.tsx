"use client";

import { Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * MV Announcements' empty-state welcome card (owner, 2026-12-03) — a pure UI
 * component, never written as a chat message. Shown in place of the normal message
 * list while the announcement conversation has no real user messages yet (system
 * events like "group created" don't count — see chat-view.tsx's isEmptyAnnouncement).
 */
export function AnnouncementWelcome() {
  const t = useTranslations("messages");
  return (
    <div className="flex h-full min-h-[20rem] animate-fade-in flex-col items-center justify-center text-center">
      <div
        className="mb-4 flex size-[76px] items-center justify-center rounded-[20px]"
        style={{ backgroundColor: "var(--announce-icon-bg)" }}
      >
        <Megaphone className="size-9" style={{ color: "var(--announce-icon-fg)" }} aria-hidden />
      </div>
      <div className="max-w-[380px]">
        <h2 className="text-[20px] font-semibold" style={{ color: "var(--announce-heading)" }}>
          {t("announcementWelcomeHeading")}
        </h2>
        <p className="mt-2 text-[14px]" style={{ color: "var(--announce-body)" }}>
          {t("announcementWelcomeBody")}
        </p>
        <p className="mt-2 text-[12px] opacity-80" style={{ color: "var(--announce-body)" }}>
          {t("announcementWelcomeSub")}
        </p>
      </div>
    </div>
  );
}
