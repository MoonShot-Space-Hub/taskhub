import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotesList } from "@/components/notes/notes-list";
import { getCurrentEmployee } from "@/lib/session";
import { loadMyLinks, loadMyNotes, loadNotes } from "@/server/notes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("title") };
}

/** My Notes: a private notebook — only I can see it. Write, record, keep links, all here. */
export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const [{ record }, notes, all, links, me] = await Promise.all([
    searchParams,
    loadNotes(),
    loadMyNotes(),
    loadMyLinks(),
    getCurrentEmployee(),
  ]);
  return (
    <NotesList
      notes={notes}
      archived={all.filter((n) => n.archived)}
      links={links}
      autoRecord={record === "1"}
      canPurge={me.accessLevel === "SUPER_ADMIN"}
    />
  );
}
