"use client";

import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

const WIDTH_KEY = "mv-messages-list-width";
const MIN_WIDTH = 260;
const MAX_WIDTH = 480;
const DEFAULT_WIDTH = 352; // 22rem, the previous fixed width

function clamp(n: number) {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, n));
}

const widthListeners = new Set<() => void>();
function subscribeWidth(fn: () => void) {
  widthListeners.add(fn);
  return () => widthListeners.delete(fn);
}
function readWidth(): number {
  try {
    const raw = window.localStorage.getItem(WIDTH_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? clamp(n) : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}
function storeWidth(n: number) {
  try {
    window.localStorage.setItem(WIDTH_KEY, String(n));
  } catch {
    // per-device convenience only — fine to lose on a private window
  }
  widthListeners.forEach((fn) => fn());
}

/**
 * Phones: the chat list OR one chat. Computers: the list on the left and the open
 * chat on the right, together exactly one screen high (main's padding = 5.5rem):
 * the list scrolls in its own column and the chat in its own box, so scrolling one
 * never moves the other or the message box. The divider between them drags left
 * and right like WhatsApp Web (owner, 2026-11-26: "I want... a section where I
 * can click and I can drag it left side, right side... Same like WhatsApp"); the
 * chosen width is remembered per device, a plain `localStorage` convenience, not
 * shared between people or devices. The open chat's own column never drops below
 * 360px (owner, 2026-11-30: "the name section should be fixed... full name will be
 * shown every time instead of moving here and there") — dragging the list wider
 * can no longer squeeze the open chat's header down to where a name truncates
 * unpredictably.
 */
export function MessagesShell({ list, children }: { list: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const inChat = pathname !== "/messages";
  const storedWidth = useSyncExternalStore(subscribeWidth, readWidth, () => DEFAULT_WIDTH);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragging = useRef(false);
  const listWidth = dragWidth ?? storedWidth;

  const onPointerMove = useCallback((e: PointerEvent) => {
    if (!dragging.current) return;
    setDragWidth(clamp(e.clientX));
  }, []);

  const stopDragging = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    setDragWidth((w) => {
      if (w !== null) storeWidth(w);
      return null;
    });
  }, []);

  useEffect(() => {
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stopDragging);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopDragging);
    };
  }, [onPointerMove, stopDragging]);

  const startDragging = (e: React.PointerEvent) => {
    e.preventDefault();
    dragging.current = true;
    setDragWidth(clamp(e.clientX));
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-5.5rem)] lg:grid-cols-[var(--list-w)_auto_minmax(360px,1fr)]"
      style={{ "--list-w": `${listWidth}px` } as React.CSSProperties}
    >
      <aside
        className={cn(
          "lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1",
          inChat && "hidden lg:block",
        )}
      >
        {list}
      </aside>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the chat list"
        onPointerDown={startDragging}
        className="hidden w-2 shrink-0 cursor-col-resize items-stretch justify-center lg:flex"
      >
        <span className="w-px bg-line transition-colors hover:bg-ink" />
      </div>
      <section className={cn("lg:min-h-0 lg:overflow-y-auto", !inChat && "hidden lg:block")}>
        {children}
      </section>
    </div>
  );
}
