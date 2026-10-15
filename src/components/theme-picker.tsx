"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { setTheme } from "@/app/actions/preferences";
import { THEMES, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const LABEL = { auto: "themeAuto", light: "themeLight", dark: "themeDark" } as const;

/** Auto (follows the phone) · Light · Dark. */
export function ThemePicker({ current }: { current: Theme }) {
  const t = useTranslations("me");
  const [pending, startTransition] = useTransition();

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">{t("theme")}</legend>
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((theme) => (
          <button
            key={theme}
            type="button"
            aria-pressed={current === theme}
            disabled={pending}
            onClick={() => startTransition(() => setTheme(theme))}
            className={cn(
              "min-h-12 rounded-xl border px-2 text-base font-semibold",
              current === theme
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            {t(LABEL[theme])}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
