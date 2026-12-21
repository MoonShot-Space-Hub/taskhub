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
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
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

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 1.5;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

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
 * area closes it. Zoom with + / − (buttons or keys, 0 = normal size), the mouse wheel,
 * a double-click or two fingers; drag to move around a zoomed photo.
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

  // Zoom (owner, 2026-12-21): + / − buttons, mouse wheel, double-click, pinch with two
  // fingers, and drag to move around a zoomed photo. Each photo opens at normal size —
  // the zoom belongs to the photo it was set on, so stepping to another resets it.
  const [view, setView] = useState({ at: index, z: 1, x: 0, y: 0 });
  const v = view.at === index ? view : { at: index, z: 1, x: 0, y: 0 };
  const zoomTo = (z: number) => {
    const next = clampZoom(z);
    setView({
      at: index,
      z: next,
      // Keep the same spot in the middle while zooming; back to centre at 1×.
      x: next === 1 ? 0 : (v.x * next) / v.z,
      y: next === 1 ? 0 : (v.y * next) / v.z,
    });
  };
  const zoomed = v.z > 1;
  /** Fingers / mouse on the photo: to drag a zoomed photo, or pinch with two. */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; z: number } | null>(null);
  /** While a finger or the mouse moves the photo, it follows exactly (no easing). */
  const [dragging, setDragging] = useState(false);
  /** A drag is not a tap: it must not close the viewer. */
  const moved = useRef(false);
  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  // Keys use the latest zoom without re-adding the listener on every zoom change.
  const zoomRef = useRef<(factor: number) => void>(() => {});
  useEffect(() => {
    zoomRef.current = (factor) => zoomTo(factor === 0 ? 1 : v.z * factor);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onIndexChange(index - 1);
      else if (e.key === "ArrowRight" && hasNext) onIndexChange(index + 1);
      else if (e.key === "+" || e.key === "=") zoomRef.current(ZOOM_STEP);
      else if (e.key === "-") zoomRef.current(1 / ZOOM_STEP);
      else if (e.key === "0") zoomRef.current(0);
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
      onTouchStart={(e) => {
        // A sideways swipe changes photo only with one finger on a photo at normal size.
        touchX.current = e.touches.length === 1 && !zoomed ? (e.touches[0]?.clientX ?? null) : null;
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        if (zoomed) return;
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
        <div className="flex shrink-0 items-center rounded-full border border-white/20">
          <button
            type="button"
            onClick={() => zoomTo(v.z / ZOOM_STEP)}
            disabled={v.z <= MIN_ZOOM}
            aria-label={t("zoomOut")}
            title={t("zoomOut")}
            className={cn(iconButton, "disabled:opacity-35 disabled:hover:bg-transparent")}
          >
            <ZoomOut className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => zoomTo(1)}
            aria-label={t("resetZoom")}
            title={t("resetZoom")}
            className="min-h-11 min-w-12 rounded-full px-1 text-xs font-semibold tabular-nums hover:bg-white/15"
          >
            {Math.round(v.z * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomTo(v.z * ZOOM_STEP)}
            disabled={v.z >= MAX_ZOOM}
            aria-label={t("zoomIn")}
            title={t("zoomIn")}
            className={cn(iconButton, "disabled:opacity-35 disabled:hover:bg-transparent")}
          >
            <ZoomIn className="size-5" aria-hidden />
          </button>
        </div>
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
        onClick={(e) => e.target === e.currentTarget && !zoomed && onClose()}
        onWheel={(e) => zoomTo(v.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2))}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden sm:p-6"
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
        <div
          onDoubleClick={() => zoomTo(zoomed ? 1 : 2.5)}
          // The browser's own image dragging would fight moving the photo.
          onDragStart={(e) => e.preventDefault()}
          onClick={(e) => {
            // Tapping the dark space around the photo closes it, as before.
            if (e.target === e.currentTarget && !zoomed && !moved.current) onClose();
          }}
          onPointerDown={(e) => {
            moved.current = false;
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointers.current.size === 2) pinch.current = { dist: distance(), z: v.z };
          }}
          onPointerMove={(e) => {
            const last = pointers.current.get(e.pointerId);
            if (!last) return;
            const dx = e.clientX - last.x;
            const dy = e.clientY - last.y;
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
            if (pointers.current.size === 2 && pinch.current && pinch.current.dist > 0) {
              zoomTo((pinch.current.z * distance()) / pinch.current.dist);
            } else if (pointers.current.size === 1 && zoomed) {
              setView({ ...v, x: v.x + dx, y: v.y + dy });
            }
          }}
          onPointerUp={(e) => {
            pointers.current.delete(e.pointerId);
            if (pointers.current.size === 0) setDragging(false);
            if (pointers.current.size < 2) pinch.current = null;
          }}
          onPointerCancel={(e) => {
            pointers.current.delete(e.pointerId);
            if (pointers.current.size === 0) setDragging(false);
            if (pointers.current.size < 2) pinch.current = null;
          }}
          style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}
          className={cn(
            "flex size-full items-center justify-center select-none",
            !dragging && "transition-transform duration-150 ease-out",
            zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in",
          )}
        >
          <ChatPhoto
            key={current.src}
            src={current.src}
            alt={current.alt}
            className="max-h-full max-w-full object-contain sm:rounded-md sm:border sm:border-white/15 sm:shadow-2xl"
          />
        </div>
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
