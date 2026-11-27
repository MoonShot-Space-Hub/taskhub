"use client";

import { ArrowLeftRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSwitchAccountOpen } from "./switch-account-provider";

/** Super Admin only, shown on Home (owner, 2026-11-25). */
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
    </button>
  );
}
