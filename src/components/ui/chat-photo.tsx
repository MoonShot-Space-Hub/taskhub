"use client";

import { ImageOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** An <img> for a stored photo that quietly shows "Photo unavailable" instead of the
 *  browser's own broken-image icon and bare filename when the file is gone from
 *  storage — the chat message itself is untouched, only its picture is missing. */
export function ChatPhoto({
  src,
  alt,
  className,
  onClick,
}: {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}) {
  const t = useTranslations("common");
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        onClick={onClick}
        className={cn(
          "flex min-h-24 min-w-32 flex-col items-center justify-center gap-1 bg-sunken p-2 text-muted",
          className,
        )}
      >
        <ImageOff className="size-5 shrink-0" aria-hidden />
        <span className="text-center text-xs">{t("photoUnavailable")}</span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onClick={onClick}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
