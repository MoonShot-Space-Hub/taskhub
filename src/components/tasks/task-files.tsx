"use client";

import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  archiveTaskFileAction,
  attachTaskFileAction,
  prepareTaskUploadAction,
} from "@/app/(app)/tasks/actions";
import { AudioPlayer } from "@/components/audio-player";
import { Button } from "@/components/ui/button";
import { CHAT_BUCKET, MAX_FILE_BYTES, baseMime, fileKind, isAllowedMime } from "@/lib/chat-files";
import { openFileInNewTab } from "@/lib/open-file";
import { createBrowserSupabase } from "@/lib/supabase/client";

type TaskFile = { id: string; name: string; mime: string; size: number; addedBy: string };

/** Photos and PDFs on a task. Opening goes through /api/files (permission check first). */
export function TaskFiles({
  taskId,
  files,
  canAdd,
  canRemove,
  onChanged,
}: {
  taskId: string;
  files: TaskFile[];
  canAdd: boolean;
  canRemove: (file: TaskFile) => boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("taskSheet");
  const te = useTranslations("errors");
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  if (files.length === 0 && !canAdd) return null;

  async function add(file: File) {
    const mime = baseMime(file.type || "application/octet-stream");
    if (!isAllowedMime(mime) || fileKind(mime) === "audio") return toast.error(t("fileType"));
    if (file.size > MAX_FILE_BYTES) return toast.error(t("fileTooBig"));
    setUploading(true);
    try {
      const prepared = await prepareTaskUploadAction(taskId, {
        name: file.name,
        mime,
        size: file.size,
      });
      if (!prepared.ok) {
        toast.error(
          prepared.error === "fileTooBig"
            ? t("fileTooBig")
            : prepared.error === "fileType"
              ? t("fileType")
              : te(`task.${prepared.error === "notAllowed" ? "notAllowed" : "generic"}`),
        );
        return;
      }
      const { error } = await createBrowserSupabase()
        .storage.from(CHAT_BUCKET)
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: mime });
      if (error) throw error;
      const result = await attachTaskFileAction(taskId, {
        path: prepared.path,
        name: file.name,
        mime,
        size: file.size,
      });
      if (!result.ok) throw new Error(result.error);
      onChanged();
    } catch {
      toast.error(te("generic"));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(file: TaskFile) {
    if (!window.confirm(t("removeFileConfirm", { name: file.name }))) return;
    const result = await archiveTaskFileAction(file.id);
    if (!result.ok) toast.error(te(`task.${result.error ?? "generic"}`));
    onChanged();
  }

  return (
    <section>
      <h3 className="mb-2 font-semibold">{t("files")}</h3>
      {files.length > 0 && (
        <ul className="mb-2 flex flex-col gap-2">
          {files.map((f) => {
            const isAudio = fileKind(f.mime) === "audio";
            const Icon = fileKind(f.mime) === "image" ? ImageIcon : FileText;
            return (
              <li
                key={f.id}
                className="glass flex items-center gap-2 rounded-xl border border-line pl-3"
              >
                {isAudio ? (
                  <AudioPlayer
                    src={`/api/files/${f.id}`}
                    downloadHref={`/api/files/${f.id}`}
                    className="min-w-0 flex-1 py-2"
                  />
                ) : (
                  <>
                    <Icon className="size-5 shrink-0 text-muted" aria-hidden />
                    <a
                      href={`/api/files/${f.id}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        e.preventDefault();
                        openFileInNewTab(`/api/files/${f.id}`);
                      }}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 font-medium hover:text-ink hover:underline"
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {Math.max(1, Math.round(f.size / 1024))} KB
                      </span>
                    </a>
                  </>
                )}
                {canRemove(f) && (
                  <button
                    type="button"
                    onClick={() => remove(f)}
                    aria-label={t("removeFile", { name: f.name })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-sunken hover:text-red"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canAdd && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void add(file);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={uploading}
            onClick={() => input.current?.click()}
          >
            <Paperclip /> {uploading ? t("uploading") : t("addFile")}
          </Button>
        </>
      )}
    </section>
  );
}
