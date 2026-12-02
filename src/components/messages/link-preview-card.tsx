"use client";

import { useEffect, useState } from "react";
import { loadLinkPreviewAction } from "@/app/(app)/messages/actions";

type Preview = Awaited<ReturnType<typeof loadLinkPreviewAction>>;

/**
 * A small title / image card under a pasted link, like WhatsApp. Loads after the
 * message renders (never blocks sending or reading the chat) and shows nothing if the
 * page has no preview worth showing (not HTML, fetch failed, blocked host, …).
 */
export function LinkPreviewCard({ url }: { url: string }) {
  const [preview, setPreview] = useState<Preview>(null);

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

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className="clear-both mt-1 flex items-stretch gap-2 overflow-hidden rounded-lg border border-black/10 bg-black/5 text-left dark:border-white/10 dark:bg-white/10"
    >
      {preview.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview.imageUrl} alt="" className="h-16 w-16 shrink-0 object-cover" />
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
