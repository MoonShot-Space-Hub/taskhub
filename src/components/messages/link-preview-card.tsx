"use client";

import { Play } from "lucide-react";
import { useEffect, useLayoutEffect, useState } from "react";
import { loadLinkPreviewAction } from "@/app/(app)/messages/actions";
import { videoLinkKind } from "@/lib/video-links";
import { cn } from "@/lib/utils";

type Preview = Awaited<ReturnType<typeof loadLinkPreviewAction>>;

/**
 * A link's preview, on top of the message with the link below it, like WhatsApp. It
 * sets the bubble's width (.cs-preview in globals.css), so a long link wraps under the
 * picture instead of leaving empty space beside it. Loads after the message renders
 * (never blocks sending or reading the chat) and shows nothing if the page has no
 * preview worth showing (not HTML, fetch failed, blocked host, …).
 */
export function LinkPreviewCard({ url, onShown }: { url: string; onShown?: () => void }) {
  const [preview, setPreview] = useState<Preview>(null);
  /** An image that won't load (an expired Instagram link…) is left out, not shown broken. */
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    let alive = true;
    loadLinkPreviewAction(url).then((p) => {
      if (alive) setPreview(p);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  const shown = !!preview && !!(preview.title || preview.description || preview.imageUrl);
  useLayoutEffect(() => {
    if (shown) onShown?.();
  }, [shown, onShown]);

  if (!preview || !shown) return null;
  const imageUrl = imageBroken ? null : preview.imageUrl;
  const video = videoLinkKind(url);
  const big = video !== null && imageUrl !== null;
  const source =
    video === "youtube"
      ? ["YouTube", preview.description].filter(Boolean).join(" · ")
      : video === "instagram"
        ? "Instagram"
        : preview.siteName;

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(
        "cs-preview overflow-hidden bg-black/5 text-left dark:bg-white/10",
        big ? "block" : "flex items-stretch",
      )}
    >
      {imageUrl && (
        <span className={cn("relative block bg-black/10", !big && "w-20 shrink-0")}>
          {/* The shape is fixed before the picture arrives, so the chat doesn't jump. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImageBroken(true)}
            className={cn(
              "block w-full object-cover",
              !big
                ? "absolute inset-0 h-full"
                : video === "youtube"
                  ? "aspect-video"
                  : "aspect-square",
            )}
          />
          {big && (
            <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
              <span className="flex size-12 items-center justify-center rounded-full bg-black/60 text-white">
                <Play className="size-6 translate-x-0.5 fill-current" />
              </span>
            </span>
          )}
        </span>
      )}
      <span className={cn("block min-w-0 flex-1 px-2.5 py-2 leading-snug", !big && "min-h-16")}>
        {preview.title && (
          <span className="line-clamp-2 text-sm font-semibold [overflow-wrap:anywhere]">
            {preview.title}
          </span>
        )}
        {!video && preview.description && (
          <span className="mt-0.5 line-clamp-2 text-xs [overflow-wrap:anywhere] opacity-80">
            {preview.description}
          </span>
        )}
        {source && <span className="mt-0.5 block truncate text-xs opacity-65">{source}</span>}
      </span>
    </a>
  );
}
