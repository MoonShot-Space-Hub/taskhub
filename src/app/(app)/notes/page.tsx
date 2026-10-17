import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotesList } from "@/components/notes/notes-list";
import { loadMyNotes } from "@/server/notes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("title") };
}

/** My Notes: a private notebook — only I can see it. */
export default async function NotesPage() {
  return <NotesList notes={await loadMyNotes()} />;
}
