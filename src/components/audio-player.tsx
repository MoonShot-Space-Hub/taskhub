"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const SPEEDS = [1, 1.5, 2] as const;

/**
 * A voice note / recording player with a 1× / 1.5× / 2× speed button, like WhatsApp.
 * If this phone cannot play the file (older recordings in WebM on an iPhone), it
 * offers the download instead.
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
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const audioRef = useRef<HTMLAudioElement>(null);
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
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={src}
        onError={() => setFailed(true)}
        // The browser resets the speed when a new file loads; keep the chosen one.
        onLoadedMetadata={(e) => (e.currentTarget.playbackRate = speed)}
        className="min-w-0 flex-1"
      />
      <button
        type="button"
        onClick={() => {
          setSpeed(nextSpeed);
          if (audioRef.current) audioRef.current.playbackRate = nextSpeed;
        }}
        aria-label={t("playbackSpeed", { speed })}
        title={t("playbackSpeed", { speed })}
        className="flex h-8 min-w-11 shrink-0 items-center justify-center rounded-full bg-black/10 px-2 text-xs font-bold tabular-nums hover:bg-black/15 dark:bg-white/15 dark:hover:bg-white/20"
      >
        {speed}×
      </button>
    </span>
  );
}
