"use client";

import { Check, ExternalLink, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addLinkAction, archiveLinkAction, updateLinkAction } from "@/app/(app)/notes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cleanUrl } from "@/lib/notes";
import type { NoteLink } from "@/server/notes";

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Add or change one link button: the link, its button name, an optional description. */
function LinkForm({ link, onDone }: { link?: NoteLink; onDone: () => void }) {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const router = useRouter();
  const [url, setUrl] = useState(link?.url ?? "");
  const [label, setLabel] = useState(link?.label ?? "");
  const [description, setDescription] = useState(link?.description ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, startTransition] = useTransition();
  const badUrl = url.trim() !== "" && cleanUrl(url) === null;

  function save() {
    if (!cleanUrl(url)) return void toast.error(t("linkInvalid"));
    startTransition(async () => {
      const value = { url, label, description };
      const result = link ? await updateLinkAction(link.id, value) : await addLinkAction(value);
      if (!result.ok)
        return void toast.error(result.error === "fileType" ? t("linkInvalid") : te("generic"));
      toast.success(t("linkSaved"));
      router.refresh();
      onDone();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-ink/40 bg-surface p-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("linkUrl")}
        <Input
          autoFocus
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://docs.google.com/…"
          aria-invalid={badUrl}
        />
        {badUrl && <span className="font-normal text-red">{t("linkInvalid")}</span>}
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("linkLabel")}
        <Input
          value={label}
          maxLength={80}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("linkLabelPlaceholder")}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        <span>
          {t("linkDescription")} <span className="font-normal text-muted">({t("optional")})</span>
        </span>
        <Input
          value={description}
          maxLength={300}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("linkDescriptionPlaceholder")}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={pending || !url.trim()}>
          <Check /> {t("save")}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t("cancel")}
        </Button>
        {link &&
          (confirmRemove ? (
            <Button
              variant="danger"
              className="ml-auto"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await archiveLinkAction(link.id);
                  if (!result.ok) return void toast.error(te("generic"));
                  router.refresh();
                  onDone();
                })
              }
            >
              <Trash2 /> {t("removeYes")}
            </Button>
          ) : (
            <Button variant="danger" className="ml-auto" onClick={() => setConfirmRemove(true)}>
              <Trash2 /> {t("removeLink")}
            </Button>
          ))}
      </div>
    </div>
  );
}

/**
 * My link buttons (Google Sheets, Drive folders, …): tap a button to open the link.
 * "+ Add link" asks for the link, a button name and (if wanted) a description.
 */
export function LinkButtons({ links }: { links: NoteLink[] }) {
  const t = useTranslations("notes");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-2" aria-label={t("linksTitle")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Link2 className="size-5 text-ink" aria-hidden /> {t("linksTitle")}
        </h2>
        {!adding && (
          <Button
            variant="secondary"
            onClick={() => {
              setAdding(true);
              setEditing(null);
            }}
          >
            <Plus /> {t("addLink")}
          </Button>
        )}
      </div>

      {adding && <LinkForm onDone={() => setAdding(false)} />}

      {links.length === 0 && !adding ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">
          {t("linksEmpty")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((link) =>
            editing === link.id ? (
              <li key={link.id} className="sm:col-span-2 lg:col-span-3">
                <LinkForm link={link} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={link.id} className="flex items-stretch gap-1">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-ink-foreground hover:bg-ink-hover"
                >
                  <ExternalLink className="size-5 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{link.label}</span>
                    <span className="block truncate text-xs opacity-80">
                      {link.description || host(link.url)}
                    </span>
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(link.id);
                    setAdding(false);
                  }}
                  className="flex w-11 shrink-0 items-center justify-center rounded-2xl border border-line text-muted hover:bg-sunken"
                  aria-label={t("editLink", { name: link.label })}
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
