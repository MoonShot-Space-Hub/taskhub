"use client";

import { BellRing, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePhoneAlerts } from "@/lib/use-phone-alerts";

const SNOOZE_KEY = "mv-alerts-prompt-snoozed-until";
const SNOOZE_DAYS = 7;

function snoozed(): boolean {
  try {
    const until = localStorage.getItem(SNOOZE_KEY);
    return Boolean(until) && Date.now() < Number(until);
  } catch {
    return false;
  }
}

function snooze() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000));
  } catch {
    // Storage blocked: the banner just shows again next time, which is fine.
  }
}

/**
 * Asks for phone/desktop alerts right after signing in — one tap, the same moment any
 * other notification app asks (owner, 2026-12-02: "i want notification the way i get
 * wp and other notification app... this web app is live on desktop and mobile"). Shown
 * app-wide, not just on Home, until the person turns alerts on, is already blocked, or
 * dismisses it — dismissing snoozes it for a week, not forever, so it isn't a
 * one-chance-missed thing.
 */
export function NotificationPrompt({ publicKey }: { publicKey: string }) {
  const t = useTranslations("alerts");
  const { state, pending, turnOn } = usePhoneAlerts(publicKey);
  // Lazy init so it reads localStorage once, on mount — `state` stays "checking"
  // (nothing renders) through the server render and the first client render anyway,
  // so there is nothing for this to mismatch against.
  const [hidden, setHidden] = useState(snoozed);

  if (hidden || (state !== "off" && state !== "needsInstall")) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-ink/5 px-4 py-3 lg:px-8">
      <BellRing className="size-5 shrink-0 text-ink" aria-hidden />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">{t("bannerTitle")}</span>{" "}
        {state === "needsInstall" ? (
          <>
            {t("bannerIosHint")}{" "}
            <Link href="/me" className="underline">
              {t("bannerSeeHow")}
            </Link>
          </>
        ) : (
          t("bannerHint")
        )}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        {state === "off" && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              turnOn((ok) => toast[ok ? "success" : "error"](t(ok ? "turnedOn" : "couldNotTurnOn")))
            }
          >
            {t("turnOn")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("bannerDismiss")}
          onClick={() => {
            snooze();
            setHidden(true);
          }}
        >
          <X aria-hidden />
        </Button>
      </div>
    </div>
  );
}
