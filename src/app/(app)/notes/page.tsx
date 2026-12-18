import { AudioLines, ChevronRight, FileText } from "lucide-react";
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
      {/* Meeting recordings and transcripts: a small link (owner, 2026-12-18 — recording
          itself is on the phone's bottom bar only). */}
      <Link
        href="/recordings"
        className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-text"
      >
        <AudioLines className="size-4" aria-hidden />
        {tr("recordings")} · {tr("transcripts")}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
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
