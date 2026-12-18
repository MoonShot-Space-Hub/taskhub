"use client";

import {
  Archive,
  AudioLines,
  BellRing,
  Check,
  ChevronRight,
  Download,
  FolderInput,
  FolderPlus,
  Folder as FolderIcon,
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
import {
  createFolderAction,
  createNoteAction,
  moveNoteAction,
  renameFolderAction,
  shareNoteAction,
} from "@/app/(app)/notes/actions";
import { AudioPlayer } from "@/components/audio-player";
import { DeleteForever } from "@/components/delete-forever";
import { ChatPickerSheet } from "@/components/messages/chat-extras";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { fileKind, humanSize } from "@/lib/chat-files";
import { PageHeader } from "@/components/ui/page-header";
import { MAX_RECORDING_SECONDS, clockTime } from "@/lib/notes";
import { cn } from "@/lib/utils";
import type { Note, NoteFile, NoteLink, NoteSummary } from "@/server/notes";
import { LinkButtons } from "./link-buttons";
import { uploadToNote, useRecorder, useUploadErrorText } from "./note-tools";

export type FolderRef = { id: string; title: string; parentId: string | null };

const chip =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken";

/**
 * The box at the top of Notes (and on Home): type and Save, Record, or add a photo /
 * PDF. Everything is saved at once as a new note — no other screen to open.
 */
export function NoteComposer({
  autoRecord = false,
  parentId = null,
}: {
  autoRecord?: boolean;
  /** When set, a quick note lands inside this folder instead of the top level. */
  parentId?: string | null;
}) {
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
      const created = await createNoteAction({ title, body, parentId });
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
    <div className="glass flex flex-col gap-2 rounded-2xl border border-line p-3">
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
/** Flat folder list with each one's depth, so the picker can indent nested folders. */
function folderOptions(folders: FolderRef[]): { id: string; title: string; depth: number }[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const depthOf = (id: string) => {
    let depth = 0;
    let current = byId.get(id);
    for (let i = 0; current?.parentId && i < 50; i++) {
      current = byId.get(current.parentId);
      depth++;
    }
    return depth;
  };
  return folders
    .map((f) => ({ id: f.id, title: f.title, depth: depthOf(f.id) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Pick a folder (or the top level) to move a note or folder into. */
function MovePickerSheet({
  folders,
  excludeId,
  onMove,
  onClose,
}: {
  folders: FolderRef[];
  /** A folder being moved can't be moved into itself. */
  excludeId?: string;
  onMove: (parentId: string | null) => Promise<{ ok: boolean }>;
  onClose: () => void;
}) {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const [busy, setBusy] = useState(false);
  const options = folderOptions(folders).filter((f) => f.id !== excludeId);

  async function pick(parentId: string | null) {
    setBusy(true);
    try {
      const result = await onMove(parentId);
      if (result.ok) {
        toast.success(t("moved"));
        onClose();
      } else {
        toast.error(te("generic"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("moveNoteTitle")}>
      <ul className="flex flex-col gap-1">
        <li>
          <button
            type="button"
            disabled={busy}
            onClick={() => void pick(null)}
            className="flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold hover:bg-sunken"
          >
            <NotebookPen className="size-4 text-ink" aria-hidden /> {t("topLevel")}
          </button>
        </li>
        {options.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t("noFolders")}</li>}
        {options.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void pick(f.id)}
              className="flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left hover:bg-sunken"
              style={{ paddingLeft: `${12 + f.depth * 20}px` }}
            >
              <FolderIcon className="size-4 shrink-0 text-ink" aria-hidden />
              <span className="truncate">{f.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function NoteCard({ note, folders }: { note: Note; folders: FolderRef[] }) {
  const t = useTranslations("notes");
  const router = useRouter();
  const format = useFormatter();
  const [sharing, setSharing] = useState(false);
  const [moving, setMoving] = useState(false);
  const url = (f: NoteFile, download = false) =>
    `/api/notes/files/${f.id}${download ? "?download=1" : ""}`;
  const photos = note.files.filter((f) => fileKind(f.mime) === "image");
  const audio = note.files.filter((f) => fileKind(f.mime) === "audio");
  const docs = note.files.filter((f) => fileKind(f.mime) === "pdf");

  return (
    <li className="glass flex flex-col gap-2 rounded-2xl border border-line p-4">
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
        <button type="button" onClick={() => setMoving(true)} className={chip}>
          <FolderInput className="size-4" aria-hidden /> {t("moveTo")}
        </button>
      </div>
      {sharing && (
        <ChatPickerSheet
          title={t("sendNote")}
          doneText={t("sent")}
          onSend={(chatIds) => shareNoteAction(note.id, chatIds)}
          onClose={() => setSharing(false)}
        />
      )}
      {moving && (
        <MovePickerSheet
          folders={folders}
          onMove={(parentId) => moveNoteAction(note.id, parentId)}
          onClose={() => {
            setMoving(false);
            router.refresh();
          }}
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
/** "+ New folder" with an inline name field, instead of a whole dialog. */
function NewFolderButton({ parentId }: { parentId: string | null }) {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean = title.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const result = await createFolderAction(clean, parentId);
      if (result.ok) {
        toast.success(t("folderCreated"));
        setTitle("");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(te("generic"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={chip}>
        <FolderPlus className="size-4" aria-hidden /> {t("newFolder")}
      </button>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
      <Input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void save();
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder={t("newFolderPlaceholder")}
        aria-label={t("newFolderPlaceholder")}
        className="h-11 min-w-0 flex-1 sm:w-48"
      />
      <Button onClick={() => void save()} disabled={busy || !title.trim()} aria-label={t("save")}>
        <Check />
      </Button>
      <Button variant="ghost" onClick={() => setOpen(false)} aria-label={t("cancel")}>
        <X />
      </Button>
    </div>
  );
}

/** A folder row: tap to open it, pencil to rename. */
function FolderCard({ folder }: { folder: NoteSummary }) {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(folder.title);
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean = title.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const result = await renameFolderAction(folder.id, clean);
      if (result.ok) {
        toast.success(t("folderRenamed"));
        setRenaming(false);
        router.refresh();
      } else {
        toast.error(te("generic"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (renaming) {
    return (
      <li className="glass flex items-center gap-1.5 rounded-2xl border border-line p-3">
        <Input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") setRenaming(false);
          }}
          aria-label={t("renameFolder")}
          className="h-11 min-w-0 flex-1"
        />
        <Button onClick={() => void save()} disabled={busy || !title.trim()} aria-label={t("save")}>
          <Check />
        </Button>
        <Button variant="ghost" onClick={() => setRenaming(false)} aria-label={t("cancel")}>
          <X />
        </Button>
      </li>
    );
  }
  return (
    <li className="glass flex items-center gap-1 rounded-2xl border border-line pr-2">
      <Link
        href={`/notes?folder=${folder.id}`}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 hover:bg-sunken"
      >
        <FolderIcon className="size-5 shrink-0 text-ink" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-semibold">{folder.title}</span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
      </Link>
      <button
        type="button"
        onClick={() => setRenaming(true)}
        aria-label={t("renameFolder")}
        className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-sunken"
      >
        <Pencil className="size-4" aria-hidden />
      </button>
    </li>
  );
}

/** Breadcrumbs from "My Notes" down to the open folder. */
function FolderBreadcrumbs({ path }: { path: { id: string; title: string }[] }) {
  const t = useTranslations("notes");
  return (
    <nav aria-label={t("myNotesRoot")} className="flex flex-wrap items-center gap-1 text-sm">
      <Link href="/notes" className="rounded-lg px-2 py-1 font-semibold text-ink hover:bg-sunken">
        {t("myNotesRoot")}
      </Link>
      {path.map((p, i) => {
        const isLast = i === path.length - 1;
        return (
          <span key={p.id} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted" aria-hidden />
            {isLast ? (
              <span className="px-2 py-1 font-semibold">{p.title}</span>
            ) : (
              <Link
                href={`/notes?folder=${p.id}`}
                className="rounded-lg px-2 py-1 font-semibold text-ink hover:bg-sunken"
              >
                {p.title}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function NotesList({
  folderId,
  path,
  subfolders,
  notes,
  allFolders,
  archived,
  links,
  autoRecord,
  canPurge = false,
  showReminders = true,
  meetingsCount = null,
}: {
  folderId: string | null;
  path: { id: string; title: string }[];
  subfolders: NoteSummary[];
  notes: Note[];
  allFolders: FolderRef[];
  archived: NoteSummary[];
  links: NoteLink[];
  autoRecord: boolean;
  /** Super Admin: "Delete forever" on archived notes. */
  canPurge?: boolean;
  /** Not for the Employee, HOD, Manager or HR Admin (owner, 2026-11-26). */
  showReminders?: boolean;
  /** Recorded meetings the person may see: a "Meetings" folder at the top level. */
  meetingsCount?: number | null;
}) {
  const t = useTranslations("notes");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const q = query.trim().toLowerCase();
  const tr = useTranslations("recordings");
  const showMeetings = meetingsCount !== null && meetingsCount > 0 && !folderId && !q;
  const shownFolders = subfolders.filter((f) => !q || f.title.toLowerCase().includes(q));
  const shown = notes.filter(
    (n) =>
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.body.toLowerCase().includes(q) ||
      n.files.some((f) => f.name.toLowerCase().includes(q)),
  );

  return (
    <div className="flex flex-col gap-3">
      <PageHeader page="notes" title={t("title")} subtitle={t("privateHint")} />

      {folderId && <FolderBreadcrumbs path={path} />}

      <NoteComposer autoRecord={autoRecord} parentId={folderId} />

      {!folderId && <LinkButtons links={links} />}

      <div className="flex flex-wrap items-center gap-2">
        <NewFolderButton parentId={folderId} />
        {!folderId && showReminders && (
          <Link href="/routine" className={chip}>
            <BellRing className="size-4 text-haldi" aria-hidden /> {t("reminders")}
          </Link>
        )}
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
          {notes.length + subfolders.length > 3 && (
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
          {(shownFolders.length > 0 || showMeetings) && (
            <ul className="flex flex-col gap-2">
              {/* Recorded meetings: one folder, opened like the others (owner, 2026-12-18:
                  "a separate button called Meetings, inside that all will be there"). */}
              {showMeetings && (
                <li className="glass flex items-center gap-1 rounded-2xl border border-line pr-2">
                  <Link
                    href="/recordings"
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 hover:bg-sunken"
                  >
                    <AudioLines className="size-5 shrink-0 text-red" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-semibold">{tr("meetings")}</span>
                    <span className="text-sm text-muted tabular-nums">{meetingsCount}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              )}
              {shownFolders.map((f) => (
                <FolderCard key={f.id} folder={f} />
              ))}
            </ul>
          )}
          {shown.length === 0 ? (
            shownFolders.length === 0 &&
            !showMeetings && (
              <EmptyState
                icon={NotebookPen}
                title={q ? t("noMatch") : folderId ? t("emptyFolder") : t("empty")}
              />
            )
          ) : (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
              {shown.map((n) => (
                <NoteCard key={n.id} note={n} folders={allFolders} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
