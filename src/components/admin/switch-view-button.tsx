"use client";

import { ArrowLeftRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSwitchAccountOpen } from "./switch-account-provider";

/** Super Admin only, shown on Home (owner, 2026-11-25). Ctrl + H opens the same dialog. */
export function SwitchViewButton() {
  const t = useTranslations("impersonation");
  const open = useSwitchAccountOpen();
  return (
    <button
      type="button"
      onClick={open}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold hover:bg-sunken"
    >
      <ArrowLeftRight className="size-5" aria-hidden />
      {t("switchTitle")}
      <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-xs text-muted sm:inline">
        Ctrl H
      </kbd>
    </button>
  );
}
