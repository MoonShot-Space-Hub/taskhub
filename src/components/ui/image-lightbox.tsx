"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Forward,
  MessageCircle,
  Pin,
  PinOff,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChatPhoto } from "@/components/ui/chat-photo";
import { openFileInNewTab } from "@/lib/open-file";
import { cn } from "@/lib/utils";

export type LightboxImage = {
  src: string;
  alt: string;
  downloadHref: string;
  /** Who sent it, shown in the top bar ("You" for my own). */
  sender?: string;
  /** When it was sent, already formatted (e.g. "Today, 3:36 PM"). */
  sentAt?: string;
  /** The message text sent with the photo, if any. */
  caption?: string;
  /** Offer "Message <sender>" for this photo (someone else's photo in a group). */
  canMessageSender?: boolean;
};

const CAPTION_LINK = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g;

/** First letters of a name, for the round badge in the top bar. */
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/**
 * Full-screen photo viewer, laid out like WhatsApp's: a top bar with who sent the
 * photo and when (plus download / close), the photo fitted in the middle, its
 * caption under it, and a strip of every photo in the chat at the bottom to jump
 * between them. Arrow keys / arrows step left and right, Escape or tapping the dark
 * area closes it.
 *
 * Portaled to <body> on purpose: the chat panel is a `glass` card (backdrop-filter),
 * which makes a `position: fixed` child stick to that card instead of the screen —
 * the viewer used to open squeezed inside the chat panel with the photo spilling
 * off the top and the close button out of sight.
 */
export function ImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
  onForward,
  onMessageSender,
  onPin,
  isPinned,
}: {
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Forward the photo showing (the viewer closes and the forward list opens). */
  onForward?: (index: number) => void;
  /** Open a personal chat with whoever sent the photo showing. */
  onMessageSender?: (index: number) => void;
  /** Pin (or unpin) the photo showing at the top of the chat. */
  onPin?: (index: number) => void;
  /** Is the photo at this index the chat's pinned message? */
  isPinned?: (index: number) => boolean;
}) {
  const t = useTranslations("common");
  const tm = useTranslations("messages");
  /** Where a finger first touched, so a sideways swipe moves between photos on a phone. */
  const touchX = useRef<number | null>(null);
  const current = images[index];
  const hasPrev = index > 0;
  const hasNext = index < images.length - 1;
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onIndexChange(index - 1);
      else if (e.key === "ArrowRight" && hasNext) onIndexChange(index + 1);
    };
    document.addEventListener("keydown", onKey);
    // The page behind must not scroll while the viewer is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, onIndexChange, index, hasPrev, hasNext]);

  // Keep the selected thumbnail in view as you step through the photos.
  useEffect(() => {
    stripRef.current
      ?.querySelector<HTMLElement>(`[data-thumb="${index}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [index]);

  if (!current || typeof document === "undefined") return null;
  const canMessage = Boolean(onMessageSender && current.canMessageSender && current.sender);

  const iconButton =
    "flex size-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/15";
  const arrowButton =
    "absolute top-1/2 z-10 hidden size-11 sm:flex -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white hover:bg-black/70";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.sender ?? current.alt}
      // Solid black, edge to edge, respecting the phone's notch and home bar — a
      // full screen like WhatsApp's, not a box floating over the chat.
      className="fixed inset-0 z-[100] flex h-dvh flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white"
      onTouchStart={(e) => (touchX.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (start === null || end === undefined) return;
        const dx = end - start;
        if (dx > 50 && hasPrev) onIndexChange(index - 1);
        else if (dx < -50 && hasNext) onIndexChange(index + 1);
      }}
    >
      {/* Top bar — who sent it and when, like WhatsApp. */}
      <header className="flex shrink-0 items-center gap-2 border-b border-white/15 bg-black px-2 py-2 sm:gap-3 sm:px-4">
        {current.sender && (
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-sm font-semibold"
          >
            {initials(current.sender)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{current.sender ?? current.alt}</p>
          {current.sentAt && <p className="truncate text-xs text-white/70">{current.sentAt}</p>}
        </div>
        {images.length > 1 && (
          <span className="hidden shrink-0 rounded-full border border-white/20 px-2.5 py-0.5 text-xs text-white/80 sm:inline">
            {index + 1} / {images.length}
          </span>
        )}
        <button
          type="button"
          onClick={() => openFileInNewTab(current.downloadHref)}
          aria-label={t("download")}
          className={iconButton}
        >
          <Download className="size-5" aria-hidden />
        </button>
        <button type="button" onClick={onClose} aria-label={t("close")} className={iconButton}>
          <X className="size-6" aria-hidden />
        </button>
      </header>

      {/* The photo, always fully on screen (never cropped or spilling off an edge). */}
      <div
        // Only a tap on the dark area closes it — tapping the photo itself does not.
        onClick={(e) => e.target === e.currentTarget && onClose()}
        className="relative flex min-h-0 flex-1 items-center justify-center sm:p-6"
      >
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange(index - 1);
            }}
            aria-label={t("previousPhoto")}
            className={cn(arrowButton, "left-2 lg:left-4")}
          >
            <ChevronLeft className="size-6" aria-hidden />
          </button>
        )}
        <ChatPhoto
          key={current.src}
          src={current.src}
          alt={current.alt}
          className="max-h-full max-w-full object-contain sm:rounded-md sm:border sm:border-white/15 sm:shadow-2xl"
        />
        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange(index + 1);
            }}
            aria-label={t("nextPhoto")}
            className={cn(arrowButton, "right-2 lg:right-4")}
          >
            <ChevronRight className="size-6" aria-hidden />
          </button>
        )}
      </div>

      {(current.caption || images.length > 1 || onForward || onPin || canMessage) && (
        <footer className="shrink-0 border-t border-white/15 bg-black">
          {current.caption && (
            <p className="mx-auto max-w-3xl px-4 pt-3 text-center text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
              {/* Web links in the caption open in a new tab. */}
              {current.caption.split(CAPTION_LINK).map((part, i) =>
                i % 2 === 1 ? (
                  <a
                    key={i}
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="[overflow-wrap:anywhere] text-sky-300 underline"
                  >
                    {part}
                  </a>
                ) : (
                  part
                ),
              )}
            </p>
          )}
          {(onForward || onPin || canMessage) && (
            <div className="flex flex-wrap justify-center gap-2 px-3 pt-3">
              {onForward && (
                <button
                  type="button"
                  onClick={() => onForward(index)}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-4 text-sm font-semibold hover:bg-white/15"
                >
                  <Forward className="size-4" aria-hidden />
                  {tm("forward")}
                </button>
              )}
              {onPin && (
                <button
                  type="button"
                  onClick={() => onPin(index)}
                  aria-pressed={isPinned?.(index) ?? false}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-4 text-sm font-semibold hover:bg-white/15"
                >
                  {isPinned?.(index) ? (
                    <PinOff className="size-4" aria-hidden />
                  ) : (
                    <Pin className="size-4" aria-hidden />
                  )}
                  {isPinned?.(index) ? tm("unpinMessage") : tm("pinMessage")}
                </button>
              )}
              {canMessage && onMessageSender && (
                <button
                  type="button"
                  onClick={() => onMessageSender(index)}
                  className="flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-white/25 px-4 text-sm font-semibold hover:bg-white/15"
                >
                  <MessageCircle className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">
                    {tm("messagePrivately", { name: current.sender!.split(/\s+/)[0]! })}
                  </span>
                </button>
              )}
            </div>
          )}
          {images.length > 1 && (
            <div
              ref={stripRef}
              className="mx-auto no-scrollbar flex w-fit max-w-full gap-2 overflow-x-auto p-3"
            >
              {images.map((img, i) => (
                <button
                  key={`${img.src}-${i}`}
                  type="button"
                  data-thumb={i}
                  onClick={() => onIndexChange(i)}
                  aria-label={`${i + 1} / ${images.length}`}
                  aria-current={i === index}
                  className={cn(
                    "size-14 shrink-0 overflow-hidden rounded-md border-2 transition-opacity",
                    i === index
                      ? "border-white opacity-100"
                      : "border-white/20 opacity-60 hover:opacity-100",
                  )}
                >
                  <ChatPhoto src={img.src} alt={img.alt} className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </footer>
      )}
    </div>,
    document.body,
  );
}
