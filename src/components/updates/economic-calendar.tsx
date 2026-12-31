"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { calendarUrl, type CalendarScope } from "@/lib/updates";
import { Chip } from "./chip";

const DARK = "(prefers-color-scheme: dark)";

/** Is the app dark right now? (Me → Theme, or the device's own setting on "auto".) */
function readDark(): boolean {
  const picked = document.documentElement.dataset.theme;
  return picked === "dark" || (picked !== "light" && window.matchMedia(DARK).matches);
}

function subscribeDark(onChange: () => void) {
  const media = window.matchMedia(DARK);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

/** TradingView's free live calendar: medium and high importance events. */
export function EconomicCalendar() {
  const t = useTranslations("news.calendar");
  const [scope, setScope] = useState<CalendarScope>("all");
  const dark = useSyncExternalStore<boolean | null>(subscribeDark, readDark, () => null);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "india"] as const).map((s) => (
          <Chip key={s} on={scope === s} onClick={() => setScope(s)}>
            {t(s)}
          </Chip>
        ))}
      </div>
      <div className="h-[calc(100dvh-20rem)] min-h-[460px] overflow-hidden rounded-2xl border border-line bg-surface">
        {dark !== null && (
          <iframe
            key={`${scope}-${dark}`}
            src={calendarUrl(scope, dark)}
            title={t("title")}
            className="size-full border-0"
            // The calendar page never declares a dark scheme; asking for one makes the browser
            // paint a white sheet behind its dark-mode text.
            style={{ colorScheme: "light" }}
            loading="lazy"
            referrerPolicy="origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          />
        )}
      </div>
      <p className="text-sm text-muted">
        {t("hint")}{" "}
        <a
          href="https://www.tradingview.com/economic-calendar/"
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="font-semibold underline"
        >
          {t("credit")}
        </a>
      </p>
    </section>
  );
}
