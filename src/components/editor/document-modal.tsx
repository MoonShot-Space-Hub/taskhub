"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

/**
 * The Training/SOP document editor's own modal — a solid, opaque document window
 * (never the app's translucent "glass" look, which the owner explicitly asked this
 * one feature to avoid: "replace narrow transparent popup... reuse existing design
 * system" plus the exact light-mode spec hex values below), header and footer always
 * visible, only the content between them scrolling. `onAttemptClose` runs before
 * Escape/overlay/✕ actually close it, so the caller can ask "discard unsaved
 * changes?" first — returning `false` keeps the modal open.
 */
export function DocumentModal({
  open,
  onOpenChange,
  onAttemptClose,
  title,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Return false to cancel a close started by Escape, the overlay or ✕. */
  onAttemptClose?: () => boolean;
  title: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("common");
  const requestClose = () => {
    if (!onAttemptClose || onAttemptClose()) onOpenChange(false);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else requestClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            requestClose();
          }}
          onPointerDownOutside={(e) => {
            e.preventDefault();
            requestClose();
          }}
          className="fixed top-1/2 left-1/2 z-50 flex h-dvh max-h-dvh w-full max-w-full -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden border border-line bg-surface shadow-xl sm:h-auto sm:max-h-[90dvh] sm:max-w-[800px] sm:rounded-[14px] md:w-[92%] lg:w-[90%]"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6 sm:py-4">
            <Dialog.Title className="min-w-0 text-lg font-bold [overflow-wrap:anywhere] text-ink">
              {title}
            </Dialog.Title>
            <Dialog.Close
              className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
              aria-label={t("close")}
            >
              <X className="size-6" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>

          <div className="min-h-0 flex-1 overflow-y-auto bg-paper px-4 py-4 sm:px-6">
            {children}
          </div>

          <div className="shrink-0 border-t border-line bg-surface px-4 py-3 sm:px-6 sm:py-4">
            {footer}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
