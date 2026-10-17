"use client";

import { useEffect } from "react";

/** On the sign-in page: forget screens saved on this phone (shared phones stay private). */
export function ClearSavedScreens() {
  useEffect(() => {
    if (typeof caches !== "undefined") void caches.delete("taskhub-pages-v1").catch(() => {});
    navigator.serviceWorker?.controller?.postMessage("clear-pages");
  }, []);
  return null;
}
