import { AudioLines, ChevronRight, FileText, Mic } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { NotesList } from "@/components/notes/notes-list";
import { getCurrentEmployee } from "@/lib/session";
import {
  loadFolderNotes,
  loadFolderPath,
  loadMyFolders,
  loadMyLinks,
  loadMyNotes,
  loadSubfolders,
} from "@/server/notes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("title") };
}

/**
 * My Notes: a private notebook — only I can see it. Write, record, keep links, and
 * organise into folders, like a computer desktop (owner, 2026-11-26 audit, item 7).
 */
export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const { record, folder } = await searchParams;
  const folderId = typeof folder === "string" ? folder : null;
  const [subfolders, notes, path, allFolders, all, links, me] = await Promise.all([
    loadSubfolders(folderId),
    loadFolderNotes(folderId),
    loadFolderPath(folderId),
    loadMyFolders(),
    loadMyNotes(),
    loadMyLinks(),
    getCurrentEmployee(),
  ]);
  const t = await getTranslations("docs");
  const tr = await getTranslations("recordings");
  // Routine (Reminders) is dropped from Notes for the Employee, HOD and HR Admin
  // too, same as Home (owner, 2026-11-26: "remove routine... from home and notes
  // also... for all employes and hod"; "for hr admin team same as employe").
  const showReminders = !["MEMBER", "MANAGER", "ADMIN"].includes(me.accessLevel);
  return (
    <>
      {/* Meetings (owner, 2026-12-17): one big button to record, and the two folders. */}
      <div className="mb-4 grid grid-cols-[1fr_auto] gap-3">
        <Link
          href="/recordings?start=1"
          className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-red px-4 text-lg font-bold text-white shadow-md hover:brightness-110 active:scale-[0.99]"
        >
          <Mic className="size-7" aria-hidden /> {tr("recordMeeting")}
        </Link>
        <Link
          href="/recordings"
          className="flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl border border-line bg-surface px-4 text-sm font-semibold shadow-xs hover:bg-sunken"
        >
          <AudioLines className="size-5 text-red" aria-hidden />
          {tr("recordings")} · {tr("transcripts")}
        </Link>
      </div>
      <Link
        href="/docs"
        className="mb-4 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 font-semibold shadow-xs hover:bg-sunken lg:hidden"
      >
        <FileText className="size-5 text-ink" aria-hidden />
        <span className="flex-1">{t("notesLink")}</span>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>
      <NotesList
        folderId={folderId}
        path={path}
        subfolders={subfolders}
        notes={notes}
        allFolders={allFolders}
        archived={all.filter((n) => n.archived)}
        links={links}
        autoRecord={record === "1"}
        canPurge={me.accessLevel === "SUPER_ADMIN"}
        showReminders={showReminders}
      />
    </>
  );
}
