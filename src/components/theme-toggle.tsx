"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore, useTransition } from "react";
import { setTheme } from "@/app/actions/preferences";
import { cn } from "@/lib/utils";
import "./theme-toggle.css";

type Mode = "light" | "dark";

/** What the page shows now: the saved choice, or the device's own when on "Auto". */
function readMode(): Mode {
  const saved = document.documentElement.dataset.theme;
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

/**
 * Home's light / dark switch (owner, 2026-12-21): a little sky. In light mode the sun
 * glows on a blue day sky with clouds; switching sets the sun and raises the moon on a
 * night sky with twinkling stars, and back. The page changes at once; the choice is
 * saved like the Me screen's theme picker.
 */
export function ThemeToggle({ initial }: { initial: Mode }) {
  const t = useTranslations("me");
  const mode = useSyncExternalStore(subscribe, readMode, () => initial);
  const [, startTransition] = useTransition();
  const dark = mode === "dark";

  function flip() {
    const next: Mode = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    startTransition(() => setTheme(next));
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={dark ? t("themeToLight") : t("themeToDark")}
      title={dark ? t("themeToLight") : t("themeToDark")}
      onClick={flip}
      data-mode={mode}
      className="sky-toggle focus-visible:ring-focus relative h-11 w-[5.5rem] shrink-0 overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
    >
      <span aria-hidden className="sky-day absolute inset-0" />
      <span aria-hidden className="sky-night absolute inset-0" />
      {/* Night: stars that twinkle. */}
      <span aria-hidden className="sky-stars absolute inset-0">
        <i style={{ left: "16%", top: "26%" }} />
        <i style={{ left: "30%", top: "62%", animationDelay: "0.6s" }} />
        <i style={{ left: "44%", top: "22%", animationDelay: "1.2s" }} />
        <i style={{ left: "22%", top: "44%", animationDelay: "1.8s" }} />
        <i style={{ left: "52%", top: "54%", animationDelay: "0.9s" }} />
      </span>
      {/* Day: two soft clouds drifting. */}
      <span aria-hidden className="sky-clouds absolute inset-0">
        <i style={{ right: "14%", top: "56%" }} />
        <i style={{ right: "34%", top: "30%", animationDelay: "1.5s" }} />
      </span>
      <span
        aria-hidden
        className="sky-sun absolute top-[7px] left-[8px] size-[30px] rounded-full"
      />
      <span
        aria-hidden
        className="sky-moon absolute top-[7px] right-[8px] size-[30px] rounded-full"
      >
        <i style={{ left: "52%", top: "28%", width: 6, height: 6 }} />
        <i style={{ left: "30%", top: "58%", width: 4, height: 4 }} />
      </span>
      <span className={cn("sr-only")}>{dark ? t("themeDark") : t("themeLight")}</span>
    </button>
  );
}
