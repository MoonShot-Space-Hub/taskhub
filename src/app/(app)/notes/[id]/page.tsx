import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NoteEditor } from "@/components/notes/note-editor";
import { loadNotes } from "@/server/notes";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("title") };
}

/** One note: text that saves by itself, photos, PDFs and recordings. */
export default async function NotePage({ params }: PageProps<"/notes/[id]">) {
  const { id } = await params;
  const [note] = await loadNotes(id); // RLS: only my own notes
  if (!note) notFound();
  return <NoteEditor key={note.id} note={note} />;
}
