"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { isInstalled, isIos } from "@/lib/use-phone-alerts";

type Device = "ios" | "androidApp" | "android" | "computer";

function deviceNow(): Device {
  if (isIos()) return "ios";
  if (/Android/i.test(navigator.userAgent)) return isInstalled() ? "androidApp" : "android";
  return "computer";
}

const noSubscribe = () => () => {};

/**
 * Once someone taps "Block", a website can never ask again — only the person can undo it
 * in their phone's or browser's own settings. So this spells out exactly where to tap on
 * the device they're using, then "Check again" (the hook also notices the change on its
 * own when they come back). Owner, 2026-12-16: "notification is the main thing".
 */
export function BlockedAlertsHelp() {
  const t = useTranslations("alerts.blockedSteps");
  const device = useSyncExternalStore(noSubscribe, deviceNow, () => "computer" as Device);
  const steps = [t(`${device}1`), t(`${device}2`), t(`${device}3`)];
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div>
        <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
          <RefreshCw className="size-4" aria-hidden />
          {t("checkAgain")}
        </Button>
      </div>
    </div>
  );
}
