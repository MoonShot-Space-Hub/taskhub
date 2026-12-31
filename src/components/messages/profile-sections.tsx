"use client";

import { Bell, BellOff, ChevronRight, Phone, Search, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setMutedAction } from "@/app/(app)/messages/actions";
import { ChatPhoto } from "@/components/ui/chat-photo";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import type { ChatTheme } from "@/lib/chat-skin";
import type { MediaPreview as Preview } from "@/server/chat-extras";
import { ChatSkinPicker } from "./chat-skin-picker";

const actionClass =
  "flex min-h-16 w-24 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-2 text-sm font-semibold text-text shadow-xs hover:bg-sunken disabled:opacity-60";

/** The buttons under the name on a chat's profile, like WhatsApp: call, search, mute. */
export function ProfileActions({
  conversationId,
  name,
  muted,
  callNumber = null,
}: {
  conversationId: string;
  name: string;
  muted: boolean;
  callNumber?: string | null;
}) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const mute = (value: "8h" | "week" | "always" | null) =>
    startTransition(async () => {
      const result = await setMutedAction(conversationId, value);
      if (!result.ok) return void toast.error(te("generic"));
      router.refresh();
    });

  return (
    <div className="flex flex-wrap justify-center gap-2">
      {callNumber && (
        <a
          href={`tel:${callNumber}`}
          className={actionClass}
          aria-label={t("call", { name })}
          title={t("call", { name })}
        >
          <Phone className="size-5 text-wa-green" aria-hidden /> {t("callShort")}
        </a>
      )}
      <Link href={`/messages/${conversationId}?search=1`} className={actionClass}>
        <Search className="size-5 text-wa-green" aria-hidden /> {t("profile.search")}
      </Link>
      {muted ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => mute(null)}
          className={actionClass}
          title={t("muted")}
        >
          <BellOff className="size-5 text-muted" aria-hidden /> {t("unmute")}
        </button>
      ) : (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" disabled={pending} className={actionClass}>
              <Bell className="size-5 text-wa-green" aria-hidden /> {t("profile.mute")}
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="center"
              sideOffset={6}
              className="z-50 w-48 rounded-2xl border border-line bg-surface p-1.5 shadow-lg"
            >
              {(["8h", "week", "always"] as const).map((m) => (
                <DropdownMenu.Item
                  key={m}
                  onSelect={() => mute(m)}
                  className="flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-sm outline-none data-[highlighted]:bg-sunken"
                >
                  {t(`mute.${m}`)}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </div>
  );
}

/**
 * The newest four photos of the chat and a way to everything else (owner, 2026-12-22:
 * "like whatsapp… 4 images at bottom after the list of people", nothing to scroll).
 */
export function MediaPreview({
  conversationId,
  preview,
}: {
  conversationId: string;
  preview: Preview;
}) {
  const t = useTranslations("groups");
  const [open, setOpen] = useState<number | null>(null);
  const { photos, photoCount, total } = preview;
  const all = `/messages/${conversationId}/media`;
  const more = photoCount - photos.length;

  if (total === 0)
    return (
      <section>
        <h2 className="font-semibold">{t("mediaTitle")}</h2>
        <p className="text-sm text-muted">{t("nothingShared")}</p>
      </section>
    );

  return (
    <section className="flex flex-col gap-1">
      <Link
        href={all}
        className="-mx-2 flex min-h-11 items-center gap-2 rounded-xl px-2 hover:bg-sunken"
      >
        <h2 className="min-w-0 flex-1 font-semibold">{t("mediaTitle")}</h2>
        <span className="text-sm text-muted tabular-nums">{total}</span>
        <span className="text-sm font-semibold text-wa-green">{t("viewAll")}</span>
        <ChevronRight className="size-4 text-muted" aria-hidden />
      </Link>
      {photos.length > 0 && (
        <ul className="grid max-w-xl grid-cols-4 gap-1.5">
          {photos.map((f, i) => {
            const photo = (
              <ChatPhoto
                src={`/api/files/${f.id}`}
                alt={f.name}
                className="size-full min-h-0 min-w-0 object-cover"
              />
            );
            const tile = "relative block aspect-square w-full overflow-hidden rounded-xl bg-sunken";
            return (
              <li key={f.id}>
                {more > 0 && i === photos.length - 1 ? (
                  <Link href={all} className={tile} aria-label={t("viewAllPhotos")}>
                    {photo}
                    <span
                      className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold text-white"
                      aria-hidden
                    >
                      +{more}
                    </span>
                  </Link>
                ) : (
                  <button type="button" onClick={() => setOpen(i)} className={tile}>
                    {photo}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open !== null && (
        <ImageLightbox
          images={photos.map((f) => ({
            src: `/api/files/${f.id}`,
            alt: f.name,
            downloadHref: `/api/files/${f.id}?download=1`,
          }))}
          index={open}
          onIndexChange={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

/** Starred messages of this chat, and the chat theme (moved here from the chat's header). */
export function ProfileSettings({
  conversationId,
  theme,
  canSetTheme,
}: {
  conversationId: string;
  theme: ChatTheme;
  canSetTheme: boolean;
}) {
  const t = useTranslations("messages");
  return (
    <section className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
      <Link
        href={`/messages/starred?chat=${conversationId}`}
        className="flex min-h-14 items-center gap-3 px-4 hover:bg-sunken"
      >
        <Star className="size-5 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{t("starredTitle")}</span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
      </Link>
      <ChatSkinPicker theme={theme} canSetForEveryone={canSetTheme} />
    </section>
  );
}
