"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * While some recordings on screen are still "Transcribing…", ask the server every
 * 8 seconds (a tiny status call, not a page reload) and refresh the screen once, as
 * soon as one is ready — no manual refresh needed (owner, 2026-12-18). Stops after
 * 30 minutes; nothing happens in a hidden tab.
 */
export function TranscriptWatcher({ ids }: { ids: string[] }) {
  const router = useRouter();
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    const watching = key.split(",");
    const started = Date.now();
    let busy = false;
    const id = setInterval(async () => {
      if (busy || document.visibilityState !== "visible") return;
      if (Date.now() - started > 30 * 60 * 1000) return clearInterval(id);
      busy = true;
      try {
        const states = await Promise.all(
          watching.map((rid) =>
            fetch(`/api/recordings/status?id=${rid}`, { cache: "no-store" })
              .then((r) => (r.ok ? (r.json() as Promise<{ state: string }>) : null))
              .catch(() => null),
          ),
        );
        if (states.some((s) => s && s.state !== "working")) {
          clearInterval(id);
          router.refresh();
        }
      } finally {
        busy = false;
      }
    }, 8_000);
    return () => clearInterval(id);
  }, [key, router]);
  return null;
}
