"use client";

import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ChatPhoto } from "@/components/ui/chat-photo";
import { openFileInNewTab } from "@/lib/open-file";

export type LightboxImage = { src: string; alt: string; downloadHref: string };

/** Full-screen view of one photo, right inside the app — tap the photo again or press
 *  Escape to close. No new tab, no installed-app quirks to fight. When there is more
 *  than one photo (e.g. every photo in the open chat), left/right arrows and the
 *  arrow keys move between them, and a download button saves the one showing —
 *  the same as WhatsApp's own photo viewer. */
export function ImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations("common");
  const current = images[index];
  const hasPrev = index > 0;
  const hasNext = index < images.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onIndexChange(index - 1);
      else if (e.key === "ArrowRight" && hasNext) onIndexChange(index + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, onIndexChange, index, hasPrev, hasNext]);

  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openFileInNewTab(current.downloadHref);
        }}
        aria-label={t("download")}
        className="absolute top-4 right-20 flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <Download className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("close")}
        className="absolute top-4 right-4 flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X className="size-6" aria-hidden />
      </button>
      {hasPrev && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onIndexChange(index - 1);
          }}
          aria-label={t("previousPhoto")}
          className="absolute top-1/2 left-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 lg:left-4"
        >
          <ChevronLeft className="size-6" aria-hidden />
        </button>
      )}
      {hasNext && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onIndexChange(index + 1);
          }}
          aria-label={t("nextPhoto")}
          className="absolute top-1/2 right-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 lg:right-4"
        >
          <ChevronRight className="size-6" aria-hidden />
        </button>
      )}
      {images.length > 1 && (
        <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-3 py-1 text-sm text-white">
          {index + 1} / {images.length}
        </span>
      )}
      <div onClick={(e) => e.stopPropagation()}>
        <ChatPhoto
          src={current.src}
          alt={current.alt}
          className="max-h-full max-w-full rounded-lg object-contain"
        />
      </div>
    </div>
  );
}
