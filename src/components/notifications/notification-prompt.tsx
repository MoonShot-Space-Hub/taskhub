"use client";

import { BellRing, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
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
 * Asks for phone/desktop alerts right after signing in — no tap needed, the browser's
 * own permission dialog pops up on its own the moment the app loads, the same way
 * WhatsApp and every other notification app ask on first open (owner, 2026-12-11:
 * "make it default for notification"; follows up on 2026-12-02's "i want notification
 * the way i get wp and other notification app"). The banner itself stays only as a
 * fallback — if the person closes the browser's own dialog without choosing (so it's
 * still "off"), or the browser blocks an unprompted request, there is still a button
 * to ask again. Shown app-wide, not just on Home, until the person turns alerts on, is
 * already blocked, or dismisses it — dismissing snoozes it for a week, not forever.
 */
export function NotificationPrompt({ publicKey }: { publicKey: string }) {
  const t = useTranslations("alerts");
  const { state, pending, turnOn } = usePhoneAlerts(publicKey);
  // Lazy init so it reads localStorage once, on mount — `state` stays "checking"
  // (nothing renders) through the server render and the first client render anyway,
  // so there is nothing for this to mismatch against.
  const [hidden, setHidden] = useState(snoozed);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current || hidden || state !== "off") return;
    asked.current = true;
    turnOn((ok) => {
      if (!ok) toast.error(t("couldNotTurnOn"));
    });
    // Only once per sign-in: `state` moving to "on"/"blocked" after this never re-fires
    // (asked.current already guards it), and re-running on every `turnOn` re-render
    // would re-open the browser's own dialog each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, hidden]);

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
