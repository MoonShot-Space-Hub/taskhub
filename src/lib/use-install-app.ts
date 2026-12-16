"use client";

import { useSyncExternalStore } from "react";

/** Chrome / Edge's "Install this app?" event, held back so our own button can show it. */
export type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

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

// One shared copy of the browser's install event for the whole app. Chrome / Edge fire it
// once per page load, often before React has finished starting, so it is caught here as
// soon as this file loads rather than inside a component (which could miss it). The side
// menu's "Install app" button and the Me screen's install card both read from here.
//
// "Installed" is also remembered on this device (owner, 2026-12-16: "that button will be
// gone once the person install the app"). The installed app and normal Edge / Chrome tabs
// share the same storage, so once the app has been installed — or opened as the app even
// once — a plain browser tab hides the button too. If the browser later offers to install
// again (it only does that when the app is not installed), the note is cleared, so someone
// who removed the app gets the button back.
const INSTALLED_KEY = "mv-app-installed";

function rememberInstalled(on: boolean) {
  try {
    if (on) localStorage.setItem(INSTALLED_KEY, "1");
    else localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // Storage blocked: the button simply decides from this page alone.
  }
}

function rememberedInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

let deferred: InstallEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  if (isInstalled()) rememberInstalled(true);
  installedNow = rememberedInstalled();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep the browser's own mini-bar quiet; our button asks instead
    deferred = e as InstallEvent;
    installedNow = false;
    rememberInstalled(false);
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    rememberInstalled(true);
    notify();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type InstallResult = "accepted" | "dismissed" | "unavailable";

/**
 * Shows the browser's own "Install MV Connect?" window. Returns "unavailable" when the
 * browser has not offered it (Safari, Firefox, or Chrome / Edge not ready yet), so the
 * caller can show step-by-step instructions instead.
 */
export async function promptInstall(): Promise<InstallResult> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null; // each event can only be used once
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome;
}

export function useInstallApp() {
  const canPrompt = useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  );
  const justInstalled = useSyncExternalStore(
    subscribe,
    () => installedNow,
    () => false,
  );
  // Browser-only facts: false on the server and during hydration, real values right after,
  // so the server HTML always matches the first client render.
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const standalone = useSyncExternalStore(noSubscribe, isInstalled, () => false);
  const ios = useSyncExternalStore(noSubscribe, isIos, () => false);

  return {
    /** false until the first client render; render nothing install-related before then */
    ready,
    /** true in the installed app, and in browser tabs on a device where it is installed */
    installed: standalone || justInstalled,
    ios,
    /** true when one click can show the browser's own install window */
    canPrompt,
  };
}

const noSubscribe = () => () => {};
