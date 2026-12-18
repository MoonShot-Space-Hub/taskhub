"use client";

import { Check, Palette } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { CHAT_SKINS, setChatSkin, useChatSkin, type ChatSkin } from "@/lib/chat-skin";
import { cn } from "@/lib/utils";

/** A tiny preview of each theme: its background with one bubble from each side. */
const SWATCH: Record<ChatSkin, { bg: string; mine: string; other: string }> = {
  soft: {
    bg: "linear-gradient(180deg,#f6f7f9,#e3eaf2)",
    mine: "rgb(255 255 255 / 0.85)",
    other: "transparent",
  },
  whatsapp: { bg: "#efeae2", mine: "#d9fdd3", other: "#ffffff" },
  telegram: { bg: "linear-gradient(160deg,#dbe7bd,#94c38b)", mine: "#effdde", other: "#ffffff" },
  instagram: {
    bg: "#ffffff",
    mine: "linear-gradient(160deg,#a033ff,#0099ff)",
    other: "#efefef",
  },
};

/** The chat header's "Theme" button: pick one of four looks, kept on this device. */
export function ChatSkinPicker() {
  const t = useTranslations("messages.skins");
  const skin = useChatSkin();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={t("pick")}
          title={t("pick")}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-text shadow-xs hover:bg-sunken"
        >
          <Palette className="size-5" aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-lg"
        >
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">
            {t("pick")}
          </DropdownMenu.Label>
          {CHAT_SKINS.map((s) => (
            <DropdownMenu.Item
              key={s}
              onSelect={() => setChatSkin(s)}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm outline-none data-[highlighted]:bg-sunken"
            >
              <span
                aria-hidden
                className="flex h-9 w-12 shrink-0 flex-col justify-center gap-1 rounded-lg border border-line p-1"
                style={{ background: SWATCH[s].bg }}
              >
                <span
                  className="h-2 w-6 rounded-full border border-black/5"
                  style={{ background: SWATCH[s].other }}
                />
                <span
                  className="ml-auto h-2 w-6 rounded-full"
                  style={{ background: SWATCH[s].mine }}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block", s === skin && "font-semibold")}>{t(`${s}.name`)}</span>
                <span className="block text-xs text-muted">{t(`${s}.hint`)}</span>
              </span>
              {s === skin && <Check className="size-4 text-ink" aria-hidden />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
