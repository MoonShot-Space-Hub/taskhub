import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotesList } from "@/components/notes/notes-list";
import { loadMyNotes, loadNotes } from "@/server/notes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("title") };
}

/** My Notes: a private notebook — only I can see it. Write, record and read it all here. */
export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const [{ record }, notes, all] = await Promise.all([searchParams, loadNotes(), loadMyNotes()]);
  return (
    <NotesList notes={notes} archived={all.filter((n) => n.archived)} autoRecord={record === "1"} />
  );
}
