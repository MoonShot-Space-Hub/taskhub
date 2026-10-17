"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Download,
  FileText,
  Mic,
  Paperclip,
  Pin,
  PinOff,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  archiveNoteFileAction,
  attachNoteFileAction,
  prepareNoteUploadAction,
  saveNoteAction,
  setNoteFlagsAction,
  shareNoteAction,
  shareNoteFileAction,
} from "@/app/(app)/notes/actions";
import { ChatPickerSheet } from "@/components/messages/chat-extras";
import { Button } from "@/components/ui/button";
import { baseMime, fileKind, humanSize, isAllowedMime } from "@/lib/chat-files";
import { MAX_NOTE_FILE_BYTES, MAX_RECORDING_SECONDS, clockTime } from "@/lib/notes";
import { shrinkImage } from "@/lib/shrink-image";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Note, NoteFile } from "@/server/notes";

type SaveState = "saved" | "saving" | "unsaved" | "failed";

/** One note: text saves by itself; add photos / PDFs; record audio up to 30 minutes. */
export function NoteEditor({ note }: { note: Note }) {
  const t = useTranslations("notes");
  const tm = useTranslations("messages");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState<{ started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [sharing, setSharing] = useState<
    { kind: "note" } | { kind: "file"; file: NoteFile } | null
  >(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // --- autosave ----------------------------------------------------------------
  const latest = useRef({ title: note.title, body: note.body });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  async function flush() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    setSaveState("saving");
    const result = await saveNoteAction(note.id, latest.current);
    setSaveState(result.ok ? (dirty.current ? "unsaved" : "saved") : "failed");
  }

  function change(next: { title?: string; body?: string }) {
    latest.current = { ...latest.current, ...next };
    if (next.title !== undefined) setTitle(next.title);
    if (next.body !== undefined) setBody(next.body);
    dirty.current = true;
    setSaveState("unsaved");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  }

  // Save when leaving the page or closing the tab.
  useEffect(() => {
    const onHide = () => {
      if (dirty.current) void saveNoteAction(note.id, latest.current);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      if (timer.current) clearTimeout(timer.current);
      onHide();
    };
  }, [note.id]);

  // --- files -------------------------------------------------------------------
  async function upload(blob: Blob, name: string, durationSeconds: number | null = null) {
    const mime = baseMime(blob.type || "application/octet-stream");
    if (!isAllowedMime(mime)) return toast.error(t("fileType"));
    if (blob.size > MAX_NOTE_FILE_BYTES) return toast.error(t("fileTooBig"));
    setUploading(true);
    try {
      const prepared = await prepareNoteUploadAction(note.id, { name, mime, size: blob.size });
      if (!prepared.ok) {
        toast.error(
          prepared.error === "fileTooBig"
            ? t("fileTooBig")
            : prepared.error === "fileType"
              ? t("fileType")
              : te("generic"),
        );
        return;
      }
      const { error } = await createBrowserSupabase()
        .storage.from("chat-files")
        .uploadToSignedUrl(prepared.path, prepared.token, blob, { contentType: mime });
      if (error) throw error;
      const result = await attachNoteFileAction(note.id, {
        path: prepared.path,
        name,
        mime,
        size: blob.size,
        durationSeconds,
      });
      if (!result.ok) throw new Error(result.error);
      toast.success(durationSeconds != null ? t("recordingSaved") : t("fileAdded"));
      router.refresh();
    } catch {
      toast.error(te("generic"));
    } finally {
      setUploading(false);
    }
  }

  async function pickFiles(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      if (file.type.startsWith("image/")) {
        const { blob, name } = await shrinkImage(file);
        await upload(blob, name);
      } else {
        await upload(file, file.name);
      }
    }
  }

  // --- recording (up to 30 minutes, small file: ~32 kbit/s) -----------------------
  const recorderRef = useRef<MediaRecorder | null>(null);
  const keepOnStop = useRef(true);
  const startedAt = useRef(0);

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(tm("voiceNotSupported"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      const recorder = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: 32_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        if (!keepOnStop.current) return;
        const seconds = Math.min(
          MAX_RECORDING_SECONDS,
          Math.round((Date.now() - startedAt.current) / 1000),
        );
        const blob = new Blob(chunks, { type: baseMime(recorder.mimeType || "audio/webm") });
        const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        void upload(blob, `recording-${stamp}.${ext}`, seconds);
      };
      recorder.start(10_000); // a piece every 10 s, so a long recording is never lost at the end
      recorderRef.current = recorder;
      keepOnStop.current = true;
      startedAt.current = Date.now();
      setElapsed(0);
      setRecording({ started: startedAt.current });
    } catch {
      toast.error(tm("micBlocked"));
    }
  }

  function stopRecording(keep: boolean) {
    keepOnStop.current = keep;
    recorderRef.current?.stop();
    setRecording(null);
  }

  // Tick the clock; stop by itself at 30 minutes.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const seconds = Math.floor((Date.now() - recording.started) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_RECORDING_SECONDS) {
        keepOnStop.current = true;
        recorderRef.current?.stop();
        setRecording(null);
        toast.info(t("recordingLimit"));
      }
    }, 500);
    return () => clearInterval(id);
  }, [recording, t]);

  // Opened from the "Record" button: start straight away (and drop ?record=1).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !window.location.search.includes("record=1")) return;
    autoStarted.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void startRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the page while recording: stop the microphone.
  useEffect(
    () => () => {
      keepOnStop.current = false;
      recorderRef.current?.stop();
    },
    [],
  );

  const flags = (f: { pinned?: boolean; archived?: boolean }, done?: string) =>
    startTransition(async () => {
      await flush();
      const result = await setNoteFlagsAction(note.id, f);
      if (!result.ok) return void toast.error(te("generic"));
      if (done) toast.success(done);
      if (f.archived) router.push("/notes");
      else router.refresh();
    });

  const photos = note.files.filter((f) => fileKind(f.mime) === "image");
  const others = note.files.filter((f) => fileKind(f.mime) !== "image");
  const fileUrl = (f: NoteFile, download = false) =>
    `/api/notes/files/${f.id}${download ? "?download=1" : ""}`;

  function fileActions(f: NoteFile) {
    return (
      <span className="flex shrink-0 items-center">
        <a
          href={fileUrl(f, true)}
          className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("downloadFile", { name: f.name })}
        >
          <Download className="size-4" aria-hidden />
        </a>
        <button
          type="button"
          onClick={() => setSharing({ kind: "file", file: f })}
          className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("sendFile", { name: f.name })}
        >
          <Send className="size-4" aria-hidden />
        </button>
        {confirmRemove === f.id ? (
          <>
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  setConfirmRemove(null);
                  const result = await archiveNoteFileAction(f.id);
                  if (result.ok) router.refresh();
                  else toast.error(te("generic"));
                })
              }
              className="min-h-10 rounded-full px-2 text-sm font-semibold text-red hover:bg-sunken"
            >
              {t("removeYes")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(null)}
              className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-sunken"
              aria-label={t("cancel")}
            >
              <X className="size-4" aria-hidden />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmRemove(f.id)}
            className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-sunken"
            aria-label={t("removeFile", { name: f.name })}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:p-6">
      <header className="flex items-center gap-1">
        <Link
          href="/notes"
          onClick={() => void flush()}
          className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToNotes")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <span className="flex-1 text-sm text-muted" aria-live="polite">
          {saveState === "saving" || saveState === "unsaved"
            ? t("saving")
            : saveState === "failed"
              ? t("saveFailed")
              : t("saved")}
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() => flags({ pinned: !note.pinned })}
          className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={note.pinned ? t("unpin") : t("pin")}
          aria-pressed={note.pinned}
        >
          {note.pinned ? (
            <PinOff className="size-5" aria-hidden />
          ) : (
            <Pin className="size-5" aria-hidden />
          )}
        </button>
      </header>

      {note.archived && (
        <p className="rounded-xl bg-sunken px-3 py-2 text-sm text-muted">{t("archivedNote")}</p>
      )}

      <input
        value={title}
        maxLength={200}
        onChange={(e) => change({ title: e.target.value })}
        onBlur={() => void flush()}
        placeholder={t("titlePlaceholder")}
        aria-label={t("titleLabel")}
        className="min-h-12 w-full rounded-xl bg-transparent px-1 text-2xl font-bold outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ink"
      />
      <textarea
        value={body}
        maxLength={100_000}
        onChange={(e) => change({ body: e.target.value })}
        onBlur={() => void flush()}
        placeholder={t("bodyPlaceholder")}
        aria-label={t("bodyLabel")}
        rows={12}
        className="min-h-64 w-full resize-y rounded-xl border border-line bg-paper p-3 text-base leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ink"
      />

      {/* Add things */}
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 font-semibold focus-within:ring-2 focus-within:ring-ink hover:bg-sunken">
          <Paperclip className="size-5" aria-hidden /> {t("addFile")}
          <input
            type="file"
            multiple
            accept="image/*,application/pdf,audio/*"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              void pickFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {recording ? (
          <div
            className="flex items-center gap-2 rounded-xl border border-red bg-red/5 px-3"
            role="status"
          >
            <span className="size-3 animate-pulse rounded-full bg-red" aria-hidden />
            <span className="font-semibold tabular-nums">
              {clockTime(elapsed)} / {clockTime(MAX_RECORDING_SECONDS)}
            </span>
            <Button variant="secondary" onClick={() => stopRecording(true)}>
              <Square /> {t("stopSave")}
            </Button>
            <Button variant="ghost" onClick={() => stopRecording(false)} aria-label={t("cancel")}>
              <X />
            </Button>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => void startRecording()} disabled={uploading}>
            <Mic /> {t("record")}
          </Button>
        )}
        {uploading && <span className="self-center text-sm text-muted">{t("uploading")}</span>}
      </div>
      <p className="text-xs text-muted">{t("addHint")}</p>

      {/* Attachments */}
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((f) => (
            <li key={f.id} className="flex flex-col overflow-hidden rounded-xl border border-line">
              <a
                href={fileUrl(f)}
                target="_blank"
                rel="noopener noreferrer"
                className="block aspect-square bg-sunken"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fileUrl(f)}
                  alt={f.name}
                  loading="lazy"
                  className="size-full object-cover"
                />
              </a>
              <span className="flex justify-end">{fileActions(f)}</span>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {others.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 p-2">
              {fileKind(f.mime) === "audio" ? (
                <Mic className="size-5 shrink-0 text-wa-green" aria-hidden />
              ) : (
                <FileText className="size-5 shrink-0 text-red" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className="block text-xs text-muted">
                  {humanSize(f.size)}
                  {f.durationSeconds != null && ` · ${clockTime(f.durationSeconds)}`} ·{" "}
                  {format.dateTime(new Date(f.createdAt), {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
                {fileKind(f.mime) === "audio" && (
                  <audio
                    controls
                    preload="none"
                    src={fileUrl(f)}
                    className="mt-1 w-full max-w-sm"
                  />
                )}
              </span>
              {fileActions(f)}
            </li>
          ))}
        </ul>
      )}

      {/* Note actions */}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button
          variant="secondary"
          onClick={() =>
            startTransition(async () => {
              await flush();
              setSharing({ kind: "note" });
            })
          }
          disabled={!title.trim() && !body.trim()}
        >
          <Send /> {t("sendNote")}
        </Button>
        <Button variant="secondary" asChild>
          <a href={`/print/notes?id=${note.id}`} target="_blank" onClick={() => void flush()}>
            <Download /> {t("downloadPdf")}
          </a>
        </Button>
        {note.archived ? (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => flags({ archived: false }, t("restored"))}
          >
            <ArchiveRestore /> {t("restore")}
          </Button>
        ) : (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => flags({ archived: true }, t("archived"))}
          >
            <Archive /> {t("archive")}
          </Button>
        )}
      </div>

      {sharing && (
        <ChatPickerSheet
          title={
            sharing.kind === "note" ? t("sendNote") : t("sendFile", { name: sharing.file.name })
          }
          doneText={t("sent")}
          onSend={(chatIds) =>
            sharing.kind === "note"
              ? shareNoteAction(note.id, chatIds)
              : shareNoteFileAction(sharing.file.id, chatIds)
          }
          onClose={() => setSharing(null)}
        />
      )}
    </div>
  );
}
