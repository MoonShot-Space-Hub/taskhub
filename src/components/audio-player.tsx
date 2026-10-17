"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A voice note / recording player. If this phone cannot play the file (older
 * recordings in WebM on an iPhone), it offers the download instead.
 */
export function AudioPlayer({
  src,
  downloadHref,
  className,
}: {
  src: string;
  downloadHref: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <a
        href={downloadHref}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-sunken",
          className,
        )}
      >
        <Download className="size-4" aria-hidden /> {t("cantPlayDownload")}
      </a>
    );
  }
  return (
    <audio
      controls
      preload="metadata"
      src={src}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
