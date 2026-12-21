"use client";

import { Play } from "lucide-react";
import { useEffect, useState } from "react";
import { loadLinkPreviewAction } from "@/app/(app)/messages/actions";
import { videoLinkKind } from "@/lib/video-links";

type Preview = Awaited<ReturnType<typeof loadLinkPreviewAction>>;

/**
 * A small title / image card under a pasted link, like WhatsApp. Loads after the
 * message renders (never blocks sending or reading the chat) and shows nothing if the
 * page has no preview worth showing (not HTML, fetch failed, blocked host, …).
 */
export function LinkPreviewCard({ url }: { url: string }) {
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

  if (!preview || (!preview.title && !preview.description && !preview.imageUrl)) return null;
  const imageUrl = imageBroken ? null : preview.imageUrl;
  const video = videoLinkKind(url);

  // YouTube / Instagram: the big thumbnail on top with a play sign, then the title —
  // like WhatsApp (owner, 2026-12-21).
  if (video && imageUrl)
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer noopener"
        className="clear-both mt-1 block w-64 max-w-full overflow-hidden rounded-lg border border-black/10 bg-black/5 text-left lg:w-80 dark:border-white/10 dark:bg-white/10"
      >
        <span className="relative block bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImageBroken(true)}
            className={
              video === "youtube"
                ? "block aspect-video w-full object-cover"
                : "block max-h-80 w-full object-cover"
            }
          />
          <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
            <span className="flex size-12 items-center justify-center rounded-full bg-black/60 text-white">
              <Play className="size-6 translate-x-0.5 fill-current" />
            </span>
          </span>
        </span>
        <span className="block px-2 py-1.5">
          {preview.title && (
            <span className="line-clamp-2 text-sm font-semibold">{preview.title}</span>
          )}
          <span className="block truncate text-[11px] font-medium text-muted uppercase">
            {video === "youtube" ? "YouTube" : "Instagram"}
            {preview.description && video === "youtube" ? ` · ${preview.description}` : ""}
          </span>
        </span>
      </a>
    );

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className="clear-both mt-1 flex items-stretch gap-2 overflow-hidden rounded-lg border border-black/10 bg-black/5 text-left dark:border-white/10 dark:bg-white/10"
    >
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImageBroken(true)}
          className="h-16 w-16 shrink-0 object-cover"
        />
      )}
      <div className="min-w-0 flex-1 py-1 pr-2 pl-2">
        {preview.siteName && (
          <p className="truncate text-[11px] font-medium text-muted uppercase">
            {preview.siteName}
          </p>
        )}
        {preview.title && <p className="truncate text-sm font-semibold">{preview.title}</p>}
        {preview.description && (
          <p className="line-clamp-2 text-xs opacity-80">{preview.description}</p>
        )}
      </div>
    </a>
  );
}
