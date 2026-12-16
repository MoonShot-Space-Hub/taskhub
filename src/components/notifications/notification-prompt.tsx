"use client";

import { BellOff, BellRing, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePhoneAlerts } from "@/lib/use-phone-alerts";
import { BlockedAlertsHelp } from "./blocked-alerts-help";

const SNOOZE_KEY = "mv-alerts-prompt-snoozed-until";
const SNOOZE_DAYS = 7;
// Blocked alerts matter more than "not turned on yet": that banner only hides for a day.
const BLOCKED_SNOOZE_KEY = "mv-alerts-blocked-snoozed-until";
const BLOCKED_SNOOZE_DAYS = 1;

function snoozed(key = SNOOZE_KEY): boolean {
  try {
    const until = localStorage.getItem(key);
    return Boolean(until) && Date.now() < Number(until);
  } catch {
    return false;
  }
}

function snooze(key = SNOOZE_KEY, days = SNOOZE_DAYS) {
  try {
    localStorage.setItem(key, String(Date.now() + days * 24 * 60 * 60 * 1000));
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
 * to ask again. Shown app-wide, not just on Home, until the person turns alerts on or
 * dismisses it — dismissing snoozes it for a week, not forever. If alerts are blocked, a
 * red banner explains how to allow them again on this device (hidden for a day at most).
 */
export function NotificationPrompt({ publicKey }: { publicKey: string }) {
  const t = useTranslations("alerts");
  const { state, pending, turnOn } = usePhoneAlerts(publicKey);
  // Lazy init so it reads localStorage once, on mount — `state` stays "checking"
  // (nothing renders) through the server render and the first client render anyway,
  // so there is nothing for this to mismatch against.
  const [hidden, setHidden] = useState(() => snoozed());
  const [blockedHidden, setBlockedHidden] = useState(() => snoozed(BLOCKED_SNOOZE_KEY));
  const [showHow, setShowHow] = useState(false);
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

  if (state === "blocked") {
    if (blockedHidden) return null;
    return (
      <div
        role="alert"
        className="flex flex-col gap-3 border-b border-red/30 bg-red/10 px-4 py-3 lg:px-8"
      >
        <div className="flex flex-wrap items-center gap-3">
          <BellOff className="size-5 shrink-0 text-red" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold text-red">{t("blockedTitle")}</span> {t("blockedHint")}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            {!showHow && (
              <Button size="sm" onClick={() => setShowHow(true)}>
                {t("blockedShowHow")}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("bannerDismiss")}
              onClick={() => {
                snooze(BLOCKED_SNOOZE_KEY, BLOCKED_SNOOZE_DAYS);
                setBlockedHidden(true);
              }}
            >
              <X aria-hidden />
            </Button>
          </div>
        </div>
        {showHow && <BlockedAlertsHelp />}
      </div>
    );
  }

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
