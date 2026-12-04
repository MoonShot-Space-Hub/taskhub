"use client";

import {
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Music,
  Paperclip,
  Presentation,
  RotateCw,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_BUCKET,
  attachmentCategory,
  attachmentMaxBytes,
  humanAttachmentSize,
  isAllowedAttachment,
} from "@/lib/attachments";
import { openFileInNewTab } from "@/lib/open-file";
import { isValidDocLink } from "@/lib/rich-doc";
import { createBrowserSupabase } from "@/lib/supabase/client";

export type ExistingAttachment = {
  id: string;
  kind: "file" | "link";
  name: string | null;
  mime: string | null;
  size: number | null;
  linkUrl: string | null;
  linkLabel: string | null;
};

type LocalUpload = {
  localId: string;
  file: File;
  status: "uploading" | "error";
  message?: string;
};
type PrepareResult = { ok: true; path: string; token: string } | { ok: false; error: string };
type SimpleResult = { ok: true } | { ok: false; error: string };

const ICON_BY_MIME: Record<string, { Icon: typeof FileText; className: string }> = {
  "application/pdf": { Icon: FileText, className: "text-red" },
  "application/msword": { Icon: FileText, className: "text-focus" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    Icon: FileText,
    className: "text-focus",
  },
  "application/vnd.ms-excel": { Icon: FileSpreadsheet, className: "text-green" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    Icon: FileSpreadsheet,
    className: "text-green",
  },
  "text/csv": { Icon: FileSpreadsheet, className: "text-green" },
  "application/vnd.ms-powerpoint": { Icon: Presentation, className: "text-haldi" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    Icon: Presentation,
    className: "text-haldi",
  },
  "text/plain": { Icon: FileText, className: "text-muted" },
  "application/rtf": { Icon: FileText, className: "text-muted" },
  "text/rtf": { Icon: FileText, className: "text-muted" },
  "application/zip": { Icon: FileArchive, className: "text-muted" },
  "application/x-zip-compressed": { Icon: FileArchive, className: "text-muted" },
  "application/vnd.rar": { Icon: FileArchive, className: "text-muted" },
  "application/x-rar-compressed": { Icon: FileArchive, className: "text-muted" },
  "application/x-7z-compressed": { Icon: FileArchive, className: "text-muted" },
};

function iconFor(mime: string | null) {
  if (!mime) return { Icon: LinkIcon, className: "text-focus" };
  if (ICON_BY_MIME[mime]) return ICON_BY_MIME[mime]!;
  const category = attachmentCategory(mime);
  if (category === "image") return { Icon: ImageIcon, className: "text-focus" };
  if (category === "video") return { Icon: Film, className: "text-focus" };
  if (category === "audio") return { Icon: Music, className: "text-focus" };
  if (category === "archive") return { Icon: FileArchive, className: "text-muted" };
  return { Icon: FileText, className: "text-muted" };
}

/**
 * Attachments & Resources (owner, 2026-12-04): any number of files of the supported
 * workplace types, plus any number of resource links, replacing the old single
 * "Add PDF" / "Add link" slots (still kept as `legacyPdf`/`legacyLink` below — a
 * record saved before this change keeps showing them exactly as it always did).
 * Each file uploads and attaches on its own, the moment it's picked (progress shown
 * per card) — never deferred to the document's own Save, so one slow or failed file
 * never blocks the others. `ensureId` lets this run even on a brand new, not-yet-
 * saved record: the first file/link picked quietly saves a draft (title required)
 * to get an id, exactly like the old single-PDF flow already did at submit time.
 */
export function AttachmentsControl({
  attachments,
  ensureId,
  prepareUpload,
  attachFile,
  addLink,
  removeAttachment,
  reorder,
  fileUrl,
  onBusyChange,
  onChanged,
  legacyPdfName,
  hasLegacyPdf,
  onClearLegacyPdf,
  legacyPdfUrl,
  legacyLink,
  onLegacyLinkChange,
}: {
  attachments: ExistingAttachment[];
  ensureId: () => Promise<string | null>;
  prepareUpload: (
    id: string,
    file: { name: string; size: number; mime: string },
  ) => Promise<PrepareResult>;
  attachFile: (
    id: string,
    file: { path: string; name: string; mime: string; size: number },
  ) => Promise<SimpleResult>;
  addLink: (id: string, link: { label: string; url: string }) => Promise<SimpleResult>;
  removeAttachment: (id: string, attachmentId: string) => Promise<SimpleResult>;
  reorder: (id: string, orderedIds: string[]) => Promise<SimpleResult>;
  fileUrl: (attachmentId: string, download?: boolean) => string;
  onBusyChange: (busy: boolean) => void;
  onChanged: () => void;
  legacyPdfName: string | null;
  hasLegacyPdf: boolean;
  onClearLegacyPdf: () => Promise<void>;
  legacyPdfUrl: string;
  legacyLink: string;
  onLegacyLinkChange: (link: string) => void;
}) {
  const t = useTranslations("richEditor");
  const te = useTranslations("errors");
  const [local, setLocal] = useState<LocalUpload[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dropId = useId();
  const busyCount = useRef(0);

  function setBusy(delta: 1 | -1) {
    busyCount.current = Math.max(0, busyCount.current + delta);
    onBusyChange(busyCount.current > 0);
  }

  async function upload(file: File, localId: string) {
    setBusy(1);
    try {
      const id = await ensureId();
      if (!id) throw new Error(t("errors.generic"));
      const prepared = await prepareUpload(id, {
        name: file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
      });
      if (!prepared.ok) throw new Error(t(`errors.${prepared.error}`));
      const { error } = await createBrowserSupabase()
        .storage.from(ATTACHMENT_BUCKET)
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
      if (error) throw new Error(te("generic"));
      const attached = await attachFile(id, {
        path: prepared.path,
        name: file.name,
        mime: file.type || "application/octet-stream",
        size: file.size,
      });
      if (!attached.ok) throw new Error(t(`errors.${attached.error}`));
      setLocal((l) => l.filter((x) => x.localId !== localId));
      onChanged();
    } catch (e) {
      setLocal((l) =>
        l.map((x) =>
          x.localId === localId
            ? { ...x, status: "error", message: e instanceof Error ? e.message : te("generic") }
            : x,
        ),
      );
    } finally {
      setBusy(-1);
    }
  }

  function addFiles(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      const mime = file.type || "application/octet-stream";
      if (!isAllowedAttachment(file.name, mime)) {
        toast.error(t("attachmentTypeNotAllowed", { name: file.name }));
        continue;
      }
      if (file.size > attachmentMaxBytes(mime)) {
        toast.error(t("attachmentTooBig", { name: file.name }));
        continue;
      }
      const duplicate =
        attachments.some(
          (a) => a.kind === "file" && a.name === file.name && a.size === file.size,
        ) || local.some((l) => l.file.name === file.name && l.file.size === file.size);
      if (duplicate) {
        toast.error(t("attachmentDuplicate", { name: file.name }));
        continue;
      }
      const localId = crypto.randomUUID();
      setLocal((l) => [...l, { localId, file, status: "uploading" }]);
      void upload(file, localId);
    }
  }

  function retry(localId: string, file: File) {
    setLocal((l) =>
      l.map((x) => (x.localId === localId ? { localId, file, status: "uploading" } : x)),
    );
    void upload(file, localId);
  }

  async function submitLink() {
    const url = linkUrl.trim();
    if (!url || !isValidDocLink(url)) return setLinkError(true);
    setSavingLink(true);
    setBusy(1);
    try {
      const id = await ensureId();
      if (!id) throw new Error();
      const result = await addLink(id, { label: linkLabel.trim(), url });
      if (!result.ok) {
        toast.error(t(`errors.${result.error}`));
        return;
      }
      setLinkLabel("");
      setLinkUrl("");
      setLinkOpen(false);
      setLinkError(false);
      onChanged();
    } catch {
      toast.error(te("generic"));
    } finally {
      setSavingLink(false);
      setBusy(-1);
    }
  }

  async function remove(attachmentId: string) {
    const id = await ensureId();
    if (!id) return;
    setRemoving(attachmentId);
    const result = await removeAttachment(id, attachmentId);
    setRemoving(null);
    if (!result.ok) toast.error(t(`errors.${result.error}`));
    else onChanged();
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= attachments.length) return;
    const id = await ensureId();
    if (!id) return;
    const order = attachments.map((a) => a.id);
    [order[index], order[target]] = [order[target]!, order[index]!];
    setReordering(true);
    const result = await reorder(id, order);
    setReordering(false);
    if (!result.ok) toast.error(te("generic"));
    else onChanged();
  }

  const busy = local.some((l) => l.status === "uploading") || savingLink || reordering;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-ink">{t("attachmentsTitle")}</h3>

      {(hasLegacyPdf || legacyLink) && (
        <ul className="flex flex-col gap-2">
          {hasLegacyPdf && (
            <li className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken">
                <FileText className="size-5 text-red" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {legacyPdfName ?? t("pdf")}
              </span>
              <a
                href={legacyPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                aria-label={t("openPdf")}
              >
                <ExternalLink className="size-4" aria-hidden />
              </a>
              <button
                type="button"
                onClick={() => void onClearLegacyPdf()}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-red"
                aria-label={t("removePdf")}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          )}
          {legacyLink && (
            <li className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken">
                <LinkIcon className="text-focus size-5" aria-hidden />
              </span>
              <a
                href={legacyLink}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate text-sm font-medium hover:underline"
              >
                {legacyLink}
              </a>
              <button
                type="button"
                onClick={() => onLegacyLinkChange("")}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-red"
                aria-label={t("removeLink")}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          )}
        </ul>
      )}

      {(attachments.length > 0 || local.length > 0) && (
        <ul className="flex flex-col gap-2">
          {attachments.map((a, index) => {
            const { Icon, className } = iconFor(a.mime);
            return (
              <li
                key={a.id}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken">
                  <Icon className={`size-5 ${className}`} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  {a.kind === "file" ? (
                    <a
                      href={fileUrl(a.id)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        e.preventDefault();
                        openFileInNewTab(fileUrl(a.id));
                      }}
                      className="flex min-w-0 flex-col hover:underline"
                    >
                      <span className="truncate text-sm font-medium">{a.name}</span>
                      {a.size !== null && (
                        <span className="text-xs text-muted">{humanAttachmentSize(a.size)}</span>
                      )}
                    </a>
                  ) : (
                    <a
                      href={a.linkUrl ?? "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 flex-col hover:underline"
                    >
                      <span className="truncate text-sm font-medium">{a.linkLabel}</span>
                      <span className="truncate text-xs text-muted">{a.linkUrl}</span>
                    </a>
                  )}
                </div>
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    disabled={reordering || index === 0}
                    onClick={() => void move(index, -1)}
                    className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink disabled:opacity-30"
                    aria-label={t("moveUp")}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={reordering || index === attachments.length - 1}
                    onClick={() => void move(index, 1)}
                    className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink disabled:opacity-30"
                    aria-label={t("moveDown")}
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </button>
                  {a.kind === "file" && (
                    <a
                      href={fileUrl(a.id, true)}
                      className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                      aria-label={t("download")}
                    >
                      <Download className="size-4" aria-hidden />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={removing === a.id}
                    onClick={() => void remove(a.id)}
                    className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-red disabled:opacity-50"
                    aria-label={t("removeAttachment", { name: a.name ?? a.linkLabel ?? "" })}
                  >
                    {removing === a.id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <X className="size-4" aria-hidden />
                    )}
                  </button>
                </div>
              </li>
            );
          })}
          {local.map((l) => (
            <li
              key={l.localId}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken">
                {l.status === "uploading" ? (
                  <Loader2 className="text-focus size-5 animate-spin" aria-hidden />
                ) : (
                  <FileText className="size-5 text-red" aria-hidden />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{l.file.name}</span>
                <span className={`text-xs ${l.status === "error" ? "text-red" : "text-muted"}`}>
                  {l.status === "uploading" ? t("uploading") : l.message}
                </span>
              </div>
              {l.status === "error" && (
                <>
                  <button
                    type="button"
                    onClick={() => retry(l.localId, l.file)}
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                    aria-label={t("retry")}
                  >
                    <RotateCw className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocal((cur) => cur.filter((x) => x.localId !== l.localId))}
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-red"
                    aria-label={t("removeAttachment", { name: l.file.name })}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <label
        htmlFor={dropId}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className="hover:border-focus hover:text-focus flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line px-4 py-3 text-center text-sm text-muted"
      >
        <Paperclip className="size-4" aria-hidden />
        {t("dropFilesHint")}
        <input
          id={dropId}
          ref={fileInput}
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip /> {t("addFiles")}
        </Button>
        {!linkOpen && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setLinkOpen(true)}>
            <LinkIcon /> {t("addLinkAttachment")}
          </Button>
        )}
      </div>

      {linkOpen && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
          <Input
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder={t("linkLabelPlaceholder")}
          />
          <span className="flex flex-wrap items-center gap-2">
            <Input
              inputMode="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(false);
              }}
              placeholder={t("linkFieldPlaceholder")}
              aria-invalid={linkError}
              className="flex-1"
            />
            <Button type="button" size="sm" disabled={savingLink} onClick={() => void submitLink()}>
              {savingLink ? <Loader2 className="animate-spin" /> : <LinkIcon />}{" "}
              {t("addLinkAttachment")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setLinkOpen(false);
                setLinkLabel("");
                setLinkUrl("");
                setLinkError(false);
              }}
            >
              <X />
            </Button>
          </span>
          {linkError && <span className="text-sm text-red">{t("linkInvalid")}</span>}
        </div>
      )}

      {busy && (
        <p className="flex items-center gap-1 text-xs text-muted">
          <RotateCw className="size-3 animate-spin" aria-hidden /> {t("attachmentsBusy")}
        </p>
      )}
    </div>
  );
}

/** The published, read-only view of the new multi-file/multi-link attachments —
 * shown under the document's own content, alongside (never replacing) the existing
 * legacy single-PDF/link buttons each read view already has. */
export function AttachmentsReadList({
  attachments,
  fileUrl,
}: {
  attachments: ExistingAttachment[];
  fileUrl: (attachmentId: string, download?: boolean) => string;
}) {
  const t = useTranslations("richEditor");
  if (attachments.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">{t("attachmentsTitle")}</h3>
      <ul className="flex flex-col gap-2">
        {attachments.map((a) => {
          const { Icon, className } = iconFor(a.mime);
          return (
            <li
              key={a.id}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken">
                <Icon className={`size-5 ${className}`} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                {a.kind === "file" ? (
                  <a
                    href={fileUrl(a.id)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      openFileInNewTab(fileUrl(a.id));
                    }}
                    className="flex min-w-0 flex-col hover:underline"
                  >
                    <span className="truncate text-sm font-medium">{a.name}</span>
                    {a.size !== null && (
                      <span className="text-xs text-muted">{humanAttachmentSize(a.size)}</span>
                    )}
                  </a>
                ) : (
                  <a
                    href={a.linkUrl ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-col hover:underline"
                  >
                    <span className="truncate text-sm font-medium">{a.linkLabel}</span>
                    <span className="truncate text-xs text-muted">{a.linkUrl}</span>
                  </a>
                )}
              </div>
              {a.kind === "file" && (
                <a
                  href={fileUrl(a.id, true)}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                  aria-label={t("download")}
                >
                  <Download className="size-4" aria-hidden />
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
