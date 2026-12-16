"use client";

import { useEffect, useState, useTransition } from "react";
import {
  removeDeviceAction,
  saveDeviceAction,
  sendTestAlertAction,
} from "@/app/(app)/notifications/actions";

export type AlertState =
  | "checking"
  | "notSetUp" // the server has no alert keys yet
  | "needsInstall" // iPhone: alerts only work once the app is on the home screen
  | "unsupported"
  | "blocked" // the person said "Block" earlier
  | "off"
  | "on";

export type InstallEvent = Event & { prompt: () => Promise<void> };

export function isIos() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isInstalled() {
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

/**
 * Shared between the Me screen's full "Phone alerts" card and the auto-prompt banner
 * shown right after sign-in (owner, 2026-12-02: "notification... the way i get wp and
 * other notification app") — same check/turn-on/turn-off logic, two different pieces
 * of UI around it. Callers show their own toasts off each call's `onResult`.
 */
export function usePhoneAlerts(publicKey: string) {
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
      if (Notification.permission === "granted") {
        // Allowed (e.g. just unblocked in the browser's settings) but this device isn't
        // subscribed yet: no dialog is needed any more, so finish turning alerts on.
        try {
          const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: keyBytes(publicKey),
          });
          if (await saveDeviceAction(subscription.toJSON())) return "on";
        } catch {
          // Fall through: the "Turn on alerts" button can try again.
        }
      }
      return "off";
    };
    const refresh = () =>
      void check()
        .then((s) => {
          if (cancelled) return;
          setState(s);
          setInstalled(isInstalled());
          setIos(isIos());
        })
        .catch(() => {});
    refresh();

    // Someone who blocked alerts has to allow them in the browser's own settings; pick
    // that change up the moment it happens (or when they come back to the app), with
    // no reload needed.
    let status: PermissionStatus | null = null;
    if (publicKey && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: "notifications" })
        .then((s) => {
          if (cancelled) return;
          status = s;
          s.onchange = refresh;
        })
        .catch(() => {});
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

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
      if (status) status.onchange = null;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [publicKey]);

  function turnOn(onResult?: (ok: boolean) => void) {
    startTransition(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        onResult?.(false);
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
        onResult?.(true);
      } catch {
        setState("off");
        onResult?.(false);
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

  function test(onResult: (result: Awaited<ReturnType<typeof sendTestAlertAction>>) => void) {
    startTransition(async () => {
      onResult(await sendTestAlertAction());
    });
  }

  function install() {
    if (!installEvent) return;
    void installEvent.prompt();
    setInstallEvent(null);
  }

  return { state, installed, ios, installEvent, pending, turnOn, turnOff, test, install };
}
