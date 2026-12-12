"use client";

import { Lock, Megaphone, Users } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * MV Announcements' empty-state welcome card (owner, 2026-12-03) — a pure UI
 * component, never written as a chat message. Shown in place of the normal message
 * list while the announcement conversation has no real user messages yet (system
 * events like "group created" don't count — see chat-view.tsx's isEmptyAnnouncement).
 *
 * On a wide screen the chat panel is much bigger than this card, so a small card
 * dead-centred in it reads as mostly empty space on every side (owner, 2026-12-11:
 * "see the gap all 4 side"). Rather than stretch the card itself to an awkward
 * width, it carries more real content instead — a row of three short facts about
 * this group — so it reads as a proper panel, not an icon floating alone.
 */
export function AnnouncementWelcome() {
  const t = useTranslations("messages");
  const facts = [
    { Icon: Users, label: t("announcementWelcomeFactEveryone") },
    { Icon: Megaphone, label: t("announcementWelcomeFactPost") },
    { Icon: Lock, label: t("announcementWelcomeFactStay") },
  ];
  return (
    <div className="flex h-full min-h-[20rem] animate-fade-in flex-col items-center justify-center text-center">
      <div className="glass flex flex-col items-center rounded-3xl border border-line px-10 py-12 sm:px-14 sm:py-16">
        <div
          className="mb-5 flex size-24 items-center justify-center rounded-[24px]"
          style={{ backgroundColor: "var(--announce-icon-bg)" }}
        >
          <Megaphone className="size-11" style={{ color: "var(--announce-icon-fg)" }} aria-hidden />
        </div>
        <div className="max-w-[420px]">
          <h2 className="text-2xl font-semibold" style={{ color: "var(--announce-heading)" }}>
            {t("announcementWelcomeHeading")}
          </h2>
          <p className="mt-2 text-[15px]" style={{ color: "var(--announce-body)" }}>
            {t("announcementWelcomeBody")}
          </p>
          <p className="mt-1 text-[13px] opacity-80" style={{ color: "var(--announce-body)" }}>
            {t("announcementWelcomeSub")}
          </p>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          {facts.map(({ Icon, label }) => (
            <span
              key={label}
              className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-semibold"
              style={{ color: "var(--announce-body)" }}
            >
              <Icon className="size-3.5" style={{ color: "var(--announce-icon-fg)" }} aria-hidden />
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
