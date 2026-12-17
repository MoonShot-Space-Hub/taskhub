"use client";

import { Download, Link2, Mic } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { AudioPlayer } from "@/components/audio-player";
import { ChatPhoto } from "@/components/ui/chat-photo";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { fileKind, fileTypeLabel, humanSize } from "@/lib/chat-files";
import { FileTypeIcon } from "@/components/ui/file-type-icon";
import { openFileInNewTab } from "@/lib/open-file";
import { cn } from "@/lib/utils";
import type { ChatMedia } from "@/server/chat-extras";

const TABS = ["media", "docs", "voice", "links"] as const;

/** Group / contact info: everything shared in the chat — photos, documents, voice notes, links. */
export function MediaGallery({ media }: { media: ChatMedia }) {
  const t = useTranslations("groups");
  const format = useFormatter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("media");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const photos = media.files.filter((f) => fileKind(f.mime) === "image");
  const lightboxImages = photos.map((f) => ({
    src: `/api/files/${f.id}`,
    alt: f.name,
    downloadHref: `/api/files/${f.id}?download=1`,
    sentAt: format.dateTime(new Date(f.createdAt), {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  }));
  const docs = media.files.filter((f) => fileKind(f.mime) === "pdf");
  const voice = media.files.filter((f) => fileKind(f.mime) === "audio");
  const counts = {
    media: photos.length,
    docs: docs.length,
    voice: voice.length,
    links: media.links.length,
  };
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short" });

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{t("mediaTitle")}</h2>
      <div role="tablist" className="grid grid-cols-4 gap-1 rounded-xl bg-sunken p-1">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "min-h-10 rounded-lg text-sm font-semibold",
              tab === k ? "bg-surface text-ink shadow-xs" : "text-muted",
            )}
          >
            {t(`tabs.${k}`)} ({counts[k]})
          </button>
        ))}
      </div>

      {tab === "media" &&
        (photos.length ? (
          <ul className="grid grid-cols-3 gap-1 sm:grid-cols-4">
            {photos.map((f, i) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(i)}
                  className="block aspect-square overflow-hidden rounded-lg bg-sunken"
                >
                  <ChatPhoto
                    src={`/api/files/${f.id}`}
                    alt={f.name}
                    className="size-full object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-sm text-muted">{t("nothingShared")}</p>
        ))}

      {(tab === "docs" || tab === "voice") && (
        <ul className="divide-y divide-line">
          {(tab === "docs" ? docs : voice).map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2">
              {tab === "docs" ? (
                <FileTypeIcon name={f.name} mime={f.mime} className="size-6" />
              ) : (
                <Mic className="size-6 shrink-0 text-wa-green" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                {tab === "voice" ? (
                  <AudioPlayer
                    src={`/api/files/${f.id}`}
                    downloadHref={`/api/files/${f.id}?download=1`}
                    className="w-full max-w-xs"
                  />
                ) : (
                  <a
                    href={`/api/files/${f.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      openFileInNewTab(`/api/files/${f.id}`);
                    }}
                    className="block truncate font-medium hover:underline"
                  >
                    {f.name}
                  </a>
                )}
                <span className="block text-xs text-muted">
                  {tab === "docs" && `${fileTypeLabel(f.name, f.mime)} · `}
                  {humanSize(f.size)} · {date(f.createdAt)}
                </span>
              </span>
              <a
                href={`/api/files/${f.id}?download=1`}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
                aria-label={t("downloadFile", { name: f.name })}
              >
                <Download className="size-4" aria-hidden />
              </a>
            </li>
          ))}
          {(tab === "docs" ? docs : voice).length === 0 && (
            <li className="py-4 text-center text-sm text-muted">{t("nothingShared")}</li>
          )}
        </ul>
      )}

      {tab === "links" && (
        <ul className="divide-y divide-line">
          {media.links.map((l, i) => (
            <li key={`${l.messageId}-${i}`} className="flex items-center gap-3 py-2">
              <Link2 className="size-5 shrink-0 text-ink" aria-hidden />
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate text-ink hover:underline"
              >
                {l.url}
              </a>
              <span className="shrink-0 text-xs text-muted">{date(l.createdAt)}</span>
            </li>
          ))}
          {media.links.length === 0 && (
            <li className="py-4 text-center text-sm text-muted">{t("nothingShared")}</li>
          )}
        </ul>
      )}
      {lightboxIndex !== null && (
        <ImageLightbox
          images={lightboxImages}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </section>
  );
}
