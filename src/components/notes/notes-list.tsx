"use client";

import {
  Archive,
  BellRing,
  Download,
  Mic,
  NotebookPen,
  Paperclip,
  Pin,
  Plus,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createNoteAction } from "@/app/(app)/notes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { NoteSummary } from "@/server/notes";

const tile =
  "flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-2 text-center text-sm font-semibold hover:bg-sunken disabled:opacity-50";

/** "New note" and "Record" (a new note that starts recording straight away). */
export function useNewNote() {
  const t = useTranslations("notes");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function newNote(record = false) {
    startTransition(async () => {
      const title = record
        ? t("recordingTitle", {
            date: format.dateTime(new Date(), {
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
            }),
          })
        : "";
      const result = await createNoteAction(title);
      if (result.ok) router.push(`/notes/${result.id}${record ? "?record=1" : ""}`);
      else toast.error(te("generic"));
    });
  }
  return { newNote, pending };
}

/** Home: the newest notes and the two quick buttons. */
export function NotesCard({ notes }: { notes: NoteSummary[] }) {
  const t = useTranslations("notes");
  const { newNote, pending } = useNewNote();
  const latest = notes.filter((n) => !n.archived).slice(0, 3);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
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
      <div className="grid grid-cols-2 gap-2 p-3">
        <button type="button" onClick={() => newNote()} disabled={pending} className={smallTile}>
          <Plus className="size-5 text-ink" aria-hidden /> {t("new")}
        </button>
        <button
          type="button"
          onClick={() => newNote(true)}
          disabled={pending}
          className={smallTile}
        >
          <Mic className="size-5 text-red" aria-hidden /> {t("record")}
        </button>
      </div>
      {latest.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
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

const smallTile =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 font-semibold hover:bg-sunken disabled:opacity-50";

/** My Notes: pinned first, then newest. Search, archived notes, download everything. */
export function NotesList({ notes }: { notes: NoteSummary[] }) {
  const t = useTranslations("notes");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const { newNote, pending } = useNewNote();

  const q = query.trim().toLowerCase();
  const shown = notes
    .filter((n) => (q ? true : n.archived === showArchived))
    .filter((n) => !q || n.title.toLowerCase().includes(q) || n.snippet.toLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const archivedCount = notes.filter((n) => n.archived).length;

  return (
    <div className="flex flex-col gap-3">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <NotebookPen className="size-6 text-ink" aria-hidden /> {t("title")}
        </h1>
        <p className="text-sm text-muted">{t("privateHint")}</p>
      </header>

      {/* Three big buttons: write, record, reminders. */}
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => newNote()} disabled={pending} className={tile}>
          <Plus className="size-7 text-ink" aria-hidden />
          {t("new")}
        </button>
        <button type="button" onClick={() => newNote(true)} disabled={pending} className={tile}>
          <Mic className="size-7 text-red" aria-hidden />
          {t("record")}
        </button>
        <Link href="/routine" className={tile}>
          <BellRing className="size-7 text-haldi" aria-hidden />
          {t("reminders")}
        </Link>
      </div>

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

      <div className="flex flex-wrap gap-2">
        <a
          href="/print/notes"
          target="_blank"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken"
        >
          <Download className="size-4" aria-hidden /> {t("downloadAll")}
        </a>
        {(archivedCount > 0 || showArchived) && (
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-pressed={showArchived}
            className={cn(
              "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold",
              showArchived
                ? "border-ink bg-ink/10 text-ink"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            <Archive className="size-4" aria-hidden />
            {showArchived ? t("backToNotes") : t("archivedCount", { count: archivedCount })}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-10 text-center">
          <p className="text-muted">
            {q ? t("noMatch") : showArchived ? t("noArchived") : t("empty")}
          </p>
          {!q && !showArchived && (
            <Button onClick={() => newNote()} disabled={pending}>
              <Plus /> {t("new")}
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {shown.map((n) => (
            <li key={n.id}>
              <Link
                href={`/notes/${n.id}`}
                className="flex h-full flex-col gap-1 rounded-2xl border border-line bg-surface p-4 hover:bg-sunken"
              >
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {n.title || t("untitled")}
                  </span>
                  {n.pinned && (
                    <Pin className="size-4 shrink-0 text-muted" aria-label={t("pinned")} />
                  )}
                </span>
                {n.snippet && (
                  <span className="line-clamp-3 text-sm whitespace-pre-wrap text-muted">
                    {n.snippet}
                  </span>
                )}
                <span className="mt-auto flex items-center gap-2 pt-1 text-xs text-muted">
                  {format.dateTime(new Date(n.updatedAt), {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                  {n.files > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Paperclip className="size-3" aria-hidden /> {n.files}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
