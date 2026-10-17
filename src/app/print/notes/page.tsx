import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { AutoPrint } from "@/components/history/auto-print";
import { fileKind, humanSize } from "@/lib/chat-files";
import { clockTime } from "@/lib/notes";
import { getCurrentEmployee } from "@/lib/session";
import { loadNotes } from "@/server/notes";

export const metadata: Metadata = { title: "My Notes", robots: { index: false } };

/**
 * "Download PDF" for one note (?id=) or all my notes: a clean page that opens
 * "Print / Save as PDF". Photos are printed; other files are listed by name.
 */
export default async function PrintNotesPage({ searchParams }: PageProps<"/print/notes">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("notes");
  const format = await getFormatter();
  const { id } = await searchParams;
  const notes = await loadNotes(typeof id === "string" ? id : undefined);
  const when = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <main className="mx-auto max-w-3xl bg-white p-6 text-black print:p-0">
      <AutoPrint label={t("printAgain")} />
      <header className="mb-4 border-b-2 border-black pb-2">
        <h1 className="text-2xl font-bold">MK TaskHub · {t("title")}</h1>
        <p>
          {me.name} ·{" "}
          {format.dateTime(new Date(), { day: "numeric", month: "long", year: "numeric" })}
        </p>
      </header>
      {notes.length === 0 && <p>{t("empty")}</p>}
      {notes.map((n) => (
        <article key={n.id} className="mb-8 break-inside-avoid-page border-b border-black/30 pb-6">
          <h2 className="text-xl font-bold">{n.title || t("untitled")}</h2>
          <p className="mb-2 text-xs text-black/60">
            {t("updatedAt", { date: when(n.updatedAt) })}
          </p>
          <div className="whitespace-pre-wrap">{n.body}</div>
          {n.files.length > 0 && (
            <section className="mt-3">
              <h3 className="font-semibold">{t("attachments")}</h3>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {n.files
                  .filter((f) => fileKind(f.mime) === "image")
                  .map((f) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={f.id}
                      src={`/api/notes/files/${f.id}`}
                      alt={f.name}
                      className="max-h-72 w-full object-contain"
                    />
                  ))}
              </div>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {n.files
                  .filter((f) => fileKind(f.mime) !== "image")
                  .map((f) => (
                    <li key={f.id}>
                      {fileKind(f.mime) === "audio" ? "🎙" : "📄"} {f.name} · {humanSize(f.size)}
                      {f.durationSeconds != null && ` · ${clockTime(f.durationSeconds)}`}
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </article>
      ))}
    </main>
  );
}
