"use client";

import { useEffect } from "react";
import { noteAppOpenedAction } from "@/app/actions/usage";

const KEY = "mv-app-opened-day";

/**
 * Tells the server (at most once a day per device) that MV Connect was opened as the
 * installed app — from the phone's home screen or as a computer app — so the Super
 * Admin can see who has installed it. Nothing is sent from a normal browser tab.
 */
export function AppInstallBeacon() {
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(KEY) === today) return;
      localStorage.setItem(KEY, today);
    } catch {
      // Storage blocked: still fine to send once per load.
    }
    void noteAppOpenedAction();
  }, []);
  return null;
}
