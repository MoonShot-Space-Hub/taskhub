"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { setLanguage } from "@/app/actions/preferences";
import { LOCALES } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** Three big buttons: English · मराठी · हिन्दी. */
export function LanguagePicker({ className }: { className?: string }) {
  const t = useTranslations("language");
  const tm = useTranslations("me");
  const current = useLocale();
  const [pending, startTransition] = useTransition();

  return (
    <fieldset className={cn("flex flex-col gap-2", className)}>
      <legend className="mb-2 font-medium">{tm("language")}</legend>
      <div className="grid grid-cols-3 gap-2">
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-pressed={current === locale}
            disabled={pending}
            onClick={() => startTransition(() => setLanguage(locale))}
            className={cn(
              "min-h-12 rounded-xl border px-2 text-base font-semibold",
              current === locale
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            {t(locale)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
