"use client";

import {
  Archive,
  BellRing,
  Check,
  Download,
  FileText,
  Mic,
  NotebookPen,
  Paperclip,
  Pencil,
  Pin,
  Search,
  Send,
  Square,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { createNoteAction, shareNoteAction } from "@/app/(app)/notes/actions";
import { AudioPlayer } from "@/components/audio-player";
import { DeleteForever } from "@/components/delete-forever";
import { ChatPickerSheet } from "@/components/messages/chat-extras";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { fileKind, humanSize } from "@/lib/chat-files";
import { MAX_RECORDING_SECONDS, clockTime } from "@/lib/notes";
import { cn } from "@/lib/utils";
import type { Note, NoteFile, NoteLink, NoteSummary } from "@/server/notes";
import { LinkButtons } from "./link-buttons";
import { uploadToNote, useRecorder, useUploadErrorText } from "./note-tools";

const chip =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken";

/**
 * The box at the top of Notes (and on Home): type and Save, Record, or add a photo /
 * PDF. Everything is saved at once as a new note — no other screen to open.
 */
export function NoteComposer({ autoRecord = false }: { autoRecord?: boolean }) {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const uploadErrorText = useUploadErrorText();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  /** Makes the note (with what is typed), then adds the files to it. */
  async function save(files: { blob: Blob; name: string; seconds?: number }[] = [], title = "") {
    const body = text.trim();
    if (!body && files.length === 0) return;
    setBusy(true);
    try {
      const created = await createNoteAction({ title, body });
      if (!created.ok) return void toast.error(te("generic"));
      setText("");
      for (const f of files) {
        const result = await uploadToNote(created.id, f.blob, f.name, f.seconds ?? null);
        if (!result.ok) toast.error(uploadErrorText(result.error));
      }
      toast.success(files.some((f) => f.seconds != null) ? t("recordingSaved") : t("saved"));
      startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  const recorder = useRecorder((blob, name, seconds) => {
    const when = format.dateTime(new Date(), {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
    void save([{ blob, name, seconds }], t("recordingTitle", { date: when }));
  });

  // Opened with "Record" from elsewhere: start straight away (and drop ?record=1).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoRecord || autoStarted.current) return;
    autoStarted.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void recorder.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRecord]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
      {recorder.recording ? (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <span className="size-3 animate-pulse rounded-full bg-red" aria-hidden />
          <span className="flex-1 font-semibold tabular-nums">
            {t("recordingNow")} {clockTime(recorder.elapsed)} / {clockTime(MAX_RECORDING_SECONDS)}
          </span>
          <Button onClick={() => recorder.stop(true)}>
            <Square /> {t("stopSave")}
          </Button>
          <Button variant="ghost" onClick={() => recorder.stop(false)} aria-label={t("cancel")}>
            <X />
          </Button>
        </div>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
            }}
            maxLength={100_000}
            rows={3}
            placeholder={t("quickPlaceholder")}
            aria-label={t("quickPlaceholder")}
            className="min-h-24 w-full resize-y rounded-xl border border-line bg-paper p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ink"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void save()} disabled={busy || !text.trim()}>
              <Check /> {t("save")}
            </Button>
            <Button variant="secondary" onClick={() => void recorder.start()} disabled={busy}>
              <Mic className="text-red" /> {t("record")}
            </Button>
            <label
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 font-semibold focus-within:ring-2 focus-within:ring-ink hover:bg-sunken",
                busy && "pointer-events-none opacity-50",
              )}
            >
              <Paperclip className="size-5" aria-hidden /> {t("addFileShort")}
              <input
                type="file"
                multiple
                accept="image/*,application/pdf,audio/*"
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length) {
                    void save(
                      files.map((f) => ({ blob: f, name: f.name })),
                      text.trim() ? "" : files[0]!.name.replace(/\.[^.]+$/, ""),
                    );
                  }
                }}
              />
            </label>
            {busy && <span className="text-sm text-muted">{t("uploading")}</span>}
          </div>
        </>
      )}
    </div>
  );
}

/** One note in the list, shown in full: text, photos, recordings (play here), files. */
function NoteCard({ note }: { note: Note }) {
  const t = useTranslations("notes");
  const format = useFormatter();
  const [sharing, setSharing] = useState(false);
  const url = (f: NoteFile, download = false) =>
    `/api/notes/files/${f.id}${download ? "?download=1" : ""}`;
  const photos = note.files.filter((f) => fileKind(f.mime) === "image");
  const audio = note.files.filter((f) => fileKind(f.mime) === "audio");
  const docs = note.files.filter((f) => fileKind(f.mime) === "pdf");

  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {note.title && <h3 className="font-semibold break-words">{note.title}</h3>}
          <p className="text-xs text-muted">
            {format.dateTime(new Date(note.updatedAt), {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        </div>
        {note.pinned && <Pin className="size-4 shrink-0 text-muted" aria-label={t("pinned")} />}
      </div>
      {note.body && <p className="line-clamp-[12] break-words whitespace-pre-wrap">{note.body}</p>}
      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-1.5">
          {photos.map((f) => (
            <li key={f.id}>
              <a
                href={url(f)}
                target="_blank"
                rel="noopener noreferrer"
                className="block aspect-square overflow-hidden rounded-lg bg-sunken"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url(f)} alt={f.name} loading="lazy" className="size-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {audio.map((f) => (
        <div key={f.id} className="flex flex-col gap-0.5">
          <AudioPlayer src={url(f)} downloadHref={url(f, true)} className="w-full" />
          <span className="text-xs text-muted">
            🎙 {f.durationSeconds != null ? `${clockTime(f.durationSeconds)} · ` : ""}
            {humanSize(f.size)}
          </span>
        </div>
      ))}
      {docs.map((f) => (
        <a
          key={f.id}
          href={url(f)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-lg bg-sunken px-3 text-sm hover:underline"
        >
          <FileText className="size-5 shrink-0 text-red" aria-hidden />
          <span className="truncate">{f.name}</span>
        </a>
      ))}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <Link href={`/notes/${note.id}`} className={chip}>
          <Pencil className="size-4" aria-hidden /> {t("open")}
        </Link>
        {(note.title || note.body) && (
          <button type="button" onClick={() => setSharing(true)} className={chip}>
            <Send className="size-4" aria-hidden /> {t("sendNote")}
          </button>
        )}
      </div>
      {sharing && (
        <ChatPickerSheet
          title={t("sendNote")}
          doneText={t("sent")}
          onSend={(chatIds) => shareNoteAction(note.id, chatIds)}
          onClose={() => setSharing(false)}
        />
      )}
    </li>
  );
}

/** Home: the same quick box, and the newest notes. */
export function NotesCard({ notes, links }: { notes: NoteSummary[]; links: NoteLink[] }) {
  const t = useTranslations("notes");
  const latest = notes.filter((n) => !n.archived).slice(0, 3);
  return (
    <section className="flex flex-col gap-2">
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <NotebookPen className="size-5 text-ink" aria-hidden /> {t("title")}
        </h2>
        <Link
          href="/notes"
          className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-ink hover:bg-sunken"
        >
          {t("seeAll")}
        </Link>
      </header>
      <NoteComposer />
      {links.length > 0 && <LinkButtons links={links} />}
      {latest.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {latest.map((n) => (
            <li key={n.id}>
              <Link
                href={`/notes/${n.id}`}
                className="flex min-h-12 items-center gap-2 px-4 py-2 hover:bg-sunken"
              >
                <span className="min-w-0 flex-1 truncate">
                  {n.title || n.snippet || t("untitled")}
                </span>
                {n.files > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted">
                    <Paperclip className="size-3" aria-hidden /> {n.files}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The Notes tab: write / record / attach at the top, all my notes below in full. */
export function NotesList({
  notes,
  archived,
  links,
  autoRecord,
  canPurge = false,
}: {
  notes: Note[];
  archived: NoteSummary[];
  links: NoteLink[];
  autoRecord: boolean;
  /** Super Admin: "Delete forever" on archived notes. */
  canPurge?: boolean;
}) {
  const t = useTranslations("notes");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const q = query.trim().toLowerCase();
  const shown = notes.filter(
    (n) =>
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.body.toLowerCase().includes(q) ||
      n.files.some((f) => f.name.toLowerCase().includes(q)),
  );

  return (
    <div className="flex flex-col gap-3">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <NotebookPen className="size-6 text-ink" aria-hidden /> {t("title")}
        </h1>
        <p className="text-sm text-muted">{t("privateHint")}</p>
      </header>

      <NoteComposer autoRecord={autoRecord} />

      <LinkButtons links={links} />

      <div className="flex flex-wrap gap-2">
        <Link href="/routine" className={chip}>
          <BellRing className="size-4 text-haldi" aria-hidden /> {t("reminders")}
        </Link>
        <a href="/print/notes" target="_blank" className={chip}>
          <Download className="size-4" aria-hidden /> {t("downloadAll")}
        </a>
        {archived.length > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-pressed={showArchived}
            className={cn(chip, showArchived && "border-ink bg-ink/10 text-ink")}
          >
            <Archive className="size-4" aria-hidden />
            {showArchived ? t("backToNotes") : t("archivedCount", { count: archived.length })}
          </button>
        )}
      </div>

      {showArchived ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {archived.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-2 pr-3">
              <Link
                href={`/notes/${n.id}`}
                className="flex min-h-12 min-w-0 flex-1 flex-col justify-center px-4 py-2 hover:bg-sunken"
              >
                <span className="truncate font-medium">
                  {n.title || n.snippet || t("untitled")}
                </span>
                <span className="text-xs text-muted">
                  {format.dateTime(new Date(n.updatedAt), { day: "numeric", month: "short" })}
                </span>
              </Link>
              {canPurge && (
                <DeleteForever kind="note" id={n.id} name={n.title || n.snippet || t("untitled")} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <>
          {notes.length > 3 && (
            <label className="relative block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("search")}
                aria-label={t("search")}
                className="pl-9"
              />
            </label>
          )}
          {shown.length === 0 ? (
            <p className="rounded-2xl border border-line bg-surface px-4 py-8 text-center text-muted">
              {q ? t("noMatch") : t("empty")}
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
              {shown.map((n) => (
                <NoteCard key={n.id} note={n} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
