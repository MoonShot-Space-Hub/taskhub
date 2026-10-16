"use client";

import { BellRing, Download, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  removeDeviceAction,
  saveDeviceAction,
  sendTestAlertAction,
} from "@/app/(app)/notifications/actions";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

type AlertState =
  | "checking"
  | "notSetUp" // the server has no alert keys yet
  | "needsInstall" // iPhone: alerts only work once the app is on the home screen
  | "unsupported"
  | "blocked" // the person said "Block" earlier
  | "off"
  | "on";

type InstallEvent = Event & { prompt: () => Promise<void> };

function isIos() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

/** Me page: turn phone alerts on/off for this device, and how to put the app on the home screen. */
export function PhoneAlerts({ publicKey }: { publicKey: string }) {
  const t = useTranslations("alerts");
  const [state, setState] = useState<AlertState>("checking");
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const check = async (): Promise<AlertState> => {
      if (!publicKey) return "notSetUp";
      const supported =
        "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return isIos() && !isInstalled() ? "needsInstall" : "unsupported";
      if (Notification.permission === "denied") return "blocked";
      await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing && Notification.permission === "granted") {
        // Keep the server's copy fresh (it may have been removed as expired).
        await saveDeviceAction(existing.toJSON());
        return "on";
      }
      return "off";
    };
    void check().then((s) => {
      if (cancelled) return;
      setState(s);
      setInstalled(isInstalled());
      setIos(isIos());
    });

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [publicKey]);

  function turnOn() {
    startTransition(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription =
          (await registration.pushManager.getSubscription()) ??
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: keyBytes(publicKey),
          }));
        const saved = await saveDeviceAction(subscription.toJSON());
        if (!saved) throw new Error("not saved");
        setState("on");
        toast.success(t("turnedOn"));
      } catch {
        toast.error(t("couldNotTurnOn"));
      }
    });
  }

  function turnOff() {
    startTransition(async () => {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await removeDeviceAction(subscription.endpoint);
        await subscription.unsubscribe().catch(() => {});
      }
      setState("off");
    });
  }

  function test() {
    startTransition(async () => {
      const sent = await sendTestAlertAction();
      if (sent > 0) toast.success(t("testSent"));
      else toast.error(t("testFailed"));
    });
  }

  function install() {
    if (!installEvent) return;
    void installEvent.prompt();
    setInstallEvent(null);
  }

  return (
    <>
      <Card className="flex flex-col gap-3">
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-5" aria-hidden />
          {t("phoneAlerts")}
        </CardTitle>
        <p className="text-muted">{t("phoneAlertsHint")}</p>

        {state === "checking" && <p className="text-muted">…</p>}
        {state === "notSetUp" && <p className="text-muted">{t("notSetUp")}</p>}
        {state === "unsupported" && <p className="text-muted">{t("unsupported")}</p>}
        {state === "needsInstall" && <p className="font-medium">{t("iosInstallFirst")}</p>}
        {state === "blocked" && <p className="font-medium text-red">{t("blocked")}</p>}
        {state === "off" && (
          <Button onClick={turnOn} disabled={pending} size="lg" block>
            <BellRing />
            {t("turnOn")}
          </Button>
        )}
        {state === "on" && (
          <>
            <p className="font-semibold text-green">✓ {t("isOn")}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={test} disabled={pending}>
                {t("sendTest")}
              </Button>
              <Button variant="ghost" onClick={turnOff} disabled={pending}>
                {t("turnOff")}
              </Button>
            </div>
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle className="flex items-center gap-2">
          <Smartphone className="size-5" aria-hidden />
          {t("installTitle")}
        </CardTitle>
        {installed ? (
          <p className="font-semibold text-green">✓ {t("installed")}</p>
        ) : (
          <>
            <p className="text-muted">{t("installHint")}</p>
            {installEvent && (
              <Button onClick={install} size="lg" block>
                <Download />
                {t("installButton")}
              </Button>
            )}
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              {(ios ? ["ios1", "ios2", "ios3"] : ["android1", "android2", "android3"]).map((k) => (
                <li key={k}>{t(`steps.${k}`)}</li>
              ))}
            </ol>
            {!ios && <p className="text-sm text-muted">{t("steps.computer")}</p>}
          </>
        )}
      </Card>
    </>
  );
}
