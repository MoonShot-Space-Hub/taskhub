"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { setMyChatSkinAction } from "@/app/actions/chat-theme";
import { Sheet } from "@/components/ui/sheet";
import { CHAT_SKINS, type ChatSkin } from "@/lib/chat-theme";
import { cn } from "@/lib/utils";
import { SWATCH } from "./chat-skin-picker";

/**
 * Chat list → ⋮ → Chat theme (owner, 2026-12-30: "theme selector with 4-5 themes, like
 * the option in WhatsApp or Instagram… where the three dots are"). My own pick, for all
 * my chats on this device; nobody else's chats change.
 */
export function ChatThemeSheet({
  open,
  onOpenChange,
  mine,
  company,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mine: ChatSkin | null;
  company: ChatSkin;
}) {
  const t = useTranslations("messages.skins");
  const [saving, startSaving] = useTransition();
  const current = mine ?? company;

  function pick(skin: ChatSkin | null) {
    startSaving(async () => {
      const result = await setMyChatSkinAction(skin);
      if (!result.ok) return void toast.error(t("notSaved"));
      toast.success(t("savedForMe"));
      onOpenChange(false);
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("pick")} description={t("mineHint")}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {CHAT_SKINS.map((s) => (
          <li key={s}>
            <button
              type="button"
              disabled={saving}
              aria-pressed={s === current}
              onClick={() => pick(s)}
              className={cn(
                "flex w-full flex-col gap-2 rounded-2xl border-2 p-2 text-left hover:bg-sunken disabled:opacity-60",
                s === current ? "border-ink" : "border-line",
              )}
            >
              <span
                aria-hidden
                className="flex h-24 w-full flex-col justify-center gap-2 rounded-xl border border-black/10 p-3"
                style={{ background: SWATCH[s].bg }}
              >
                <span
                  className="h-5 w-3/5 rounded-full border border-black/5"
                  style={{ background: s === "soft" ? "#ffffff" : SWATCH[s].other }}
                />
                <span
                  className="ml-auto h-5 w-3/5 rounded-full border border-black/5"
                  style={{ background: s === "soft" ? "#e9e7fb" : SWATCH[s].mine }}
                />
              </span>
              <span className="flex min-h-6 items-center justify-between gap-1 px-1 text-sm font-semibold">
                {t(`${s}.name`)}
                {s === current && <Check className="size-4 shrink-0 text-ink" aria-hidden />}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {mine && (
        <button
          type="button"
          disabled={saving}
          onClick={() => pick(null)}
          className="mt-4 min-h-11 w-full rounded-xl border border-line px-4 font-semibold hover:bg-sunken disabled:opacity-60"
        >
          {t("useCompany", { name: t(`${company}.name`) })}
        </button>
      )}
    </Sheet>
  );
}
