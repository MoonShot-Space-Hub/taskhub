"use client";

import { Check, ChevronRight, ImagePlus, Palette, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { setChatThemeAction } from "@/app/actions/chat-theme";
import {
  CHAT_BGS,
  CHAT_SKINS,
  setMyChatPhoto,
  shrinkChatPhoto,
  useMyChatPhoto,
  type ChatBg,
  type ChatSkin,
  type ChatTheme,
} from "@/lib/chat-skin";
import { cn } from "@/lib/utils";

/** A tiny preview of each theme: its background with one bubble from each side. */
export const SWATCH: Record<ChatSkin, { bg: string; mine: string; other: string }> = {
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
  imessage: { bg: "#ffffff", mine: "#0070e0", other: "#e9e9eb" },
};

/** A tiny preview of each background (light mode), matching globals.css. */
const BG_SWATCH: Record<ChatBg, string> = {
  mist: "linear-gradient(160deg,#fbf6ef,#f3eef8 60%,#ecf4f4)",
  glow: "radial-gradient(circle at 10% 10%,#f9ebd8,transparent 60%),radial-gradient(circle at 90% 20%,#8cc6c5,transparent 60%),radial-gradient(circle at 70% 100%,#b6b2ea,transparent 60%),radial-gradient(circle at 0% 60%,#f2c8f7,transparent 60%),#f1eef7",
  lavender: "#efedf9",
  teal: "#e8f3f2",
  dots: "radial-gradient(#577f9c33 1px,transparent 1.5px) 0 0/8px 8px,#faf5ec",
};

/**
 * The chat theme row on a chat's profile (owner, 2026-12-22: out of the chat header,
 * "on the group profile like whatsapp"). Everyone: put their own
 * photo behind their chats (this device only), or take it away. The Super Admin also
 * picks the one theme and background everyone's chats use.
 */
export function ChatSkinPicker({
  theme,
  canSetForEveryone,
}: {
  theme: ChatTheme;
  canSetForEveryone: boolean;
}) {
  const t = useTranslations("messages.skins");
  const router = useRouter();
  const myPhoto = useMyChatPhoto();
  const fileRef = useRef<HTMLInputElement>(null);
  const [saving, startSaving] = useTransition();
  const { skin, bg } = theme;

  function setForEveryone(next: ChatTheme) {
    startSaving(async () => {
      const result = await setChatThemeAction(next);
      if (!result.ok) return void toast.error(t("photoFailed"));
      toast.success(t("savedForEveryone"));
      router.refresh();
    });
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    try {
      if (!setMyChatPhoto(await shrinkChatPhoto(file))) toast.error(t("photoFailed"));
    } catch {
      toast.error(t("photoFailed"));
    }
  }

  const itemClass =
    "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm outline-none data-[highlighted]:bg-sunken";
  const labelClass = "px-2.5 pt-1.5 pb-1 text-xs font-semibold tracking-wide text-muted uppercase";

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void pickPhoto(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            disabled={saving}
            className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-sunken disabled:opacity-60"
          >
            <Palette className="size-5 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t("pick")}</span>
              <span className="block text-sm text-muted">{t("pickHint")}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-50 max-h-[80dvh] w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-lg"
          >
            <DropdownMenu.Label className={labelClass}>{t("myPhoto")}</DropdownMenu.Label>
            <p className="px-2.5 pb-1 text-xs text-muted">{t("myPhotoHint")}</p>
            <DropdownMenu.Item onSelect={() => fileRef.current?.click()} className={itemClass}>
              <span
                aria-hidden
                className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-sunken bg-cover bg-center"
                style={myPhoto ? { backgroundImage: `url("${myPhoto}")` } : undefined}
              >
                {!myPhoto && <ImagePlus className="size-4 text-muted" />}
              </span>
              <span className="min-w-0 flex-1">{myPhoto ? t("changePhoto") : t("pickPhoto")}</span>
            </DropdownMenu.Item>
            {myPhoto && (
              <DropdownMenu.Item onSelect={() => setMyChatPhoto(null)} className={itemClass}>
                <span
                  aria-hidden
                  className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg border border-line"
                >
                  <X className="size-4 text-muted" />
                </span>
                <span className="min-w-0 flex-1">{t("removePhoto")}</span>
              </DropdownMenu.Item>
            )}

            {canSetForEveryone && (
              <>
                <DropdownMenu.Separator className="my-1.5 h-px bg-line" />
                <DropdownMenu.Label className={labelClass}>{t("forEveryone")}</DropdownMenu.Label>
                <p className="px-2.5 pb-1 text-xs text-muted">{t("forEveryoneHint")}</p>
                {CHAT_SKINS.map((s) => (
                  <DropdownMenu.Item
                    key={s}
                    onSelect={() => setForEveryone({ skin: s, bg })}
                    className={itemClass}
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
                      <span className={cn("block", s === skin && "font-semibold")}>
                        {t(`${s}.name`)}
                      </span>
                      <span className="block text-xs text-muted">{t(`${s}.hint`)}</span>
                    </span>
                    {s === skin && <Check className="size-4 text-ink" aria-hidden />}
                  </DropdownMenu.Item>
                ))}
                {skin === "soft" && (
                  <>
                    <DropdownMenu.Label className={labelClass}>
                      {t("background")}
                    </DropdownMenu.Label>
                    {CHAT_BGS.map((b) => (
                      <DropdownMenu.Item
                        key={b}
                        onSelect={() => setForEveryone({ skin, bg: b })}
                        className={itemClass}
                      >
                        <span
                          aria-hidden
                          className="flex h-9 w-12 shrink-0 flex-col justify-center gap-1 rounded-lg border border-line p-1"
                          style={{ background: BG_SWATCH[b] }}
                        >
                          <span className="h-2 w-6 rounded-full border border-black/5 bg-white" />
                          <span className="ml-auto h-2 w-6 rounded-full bg-[#e9e7fb]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block", b === bg && "font-semibold")}>
                            {t(`bgs.${b}.name`)}
                          </span>
                          <span className="block text-xs text-muted">{t(`bgs.${b}.hint`)}</span>
                        </span>
                        {b === bg && <Check className="size-4 text-ink" aria-hidden />}
                      </DropdownMenu.Item>
                    ))}
                  </>
                )}
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
