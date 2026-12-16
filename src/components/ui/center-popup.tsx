"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

/**
 * A small pop-up centred on the screen, for a quick "what's inside this
 * number" look (a count cell's matching tasks or projects) — as opposed to
 * Sheet, which is a bottom-anchored editing drawer. Owner, 2026-11-30, after
 * trying a count cell's Sheet on both the Tasks page and Home's dashboard: "I
 * want the pop-up in the center for both... it shows underline and then pop
 * up from the bottom. So it should be like in the center."
 */
export function CenterPopup({
  open,
  onOpenChange,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** A bigger pop-up, for a full report with a table (Home's "Generate report"). */
  wide?: boolean;
}) {
  const t = useTranslations("common");

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content
          className={`glass fixed top-1/2 left-1/2 z-50 flex ${wide ? "max-h-[90dvh] max-w-[1000px]" : "max-h-[80dvh] max-w-[420px]"} w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl border border-line shadow-xl`}
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
            <Dialog.Title className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">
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
          <div className="overflow-y-auto px-5 pt-2 pb-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
