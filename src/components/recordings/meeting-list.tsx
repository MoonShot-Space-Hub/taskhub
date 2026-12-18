import { AudioLines, ChevronRight } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { IST_TIME_ZONE } from "@/lib/dates";
import { clock, transcriptState } from "@/lib/recordings";
import { loadRecordings } from "@/server/recordings";
import { TranscriptWatcher } from "./transcript-watcher";

/**
 * Recorded meetings by name only (owner, 2026-12-18: "in the notes only the name of
 * meeting, when clicked inside it will show transcribe and records"). Everything the
 * person's department recorded; opening one shows its transcript, audio and zip.
 */
export async function MeetingList() {
  const t = await getTranslations("recordings");
  const format = await getFormatter();
  const list = await loadRecordings();
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="meetings-heading" className="mb-5 flex flex-col gap-2">
      <h2 id="meetings-heading" className="text-sm font-bold text-muted">
        {t("meetings")}
      </h2>
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {list.map((r) => {
          const when = format.dateTime(new Date(r.startedAt), {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: IST_TIME_ZONE,
          });
          const state = transcriptState(r.parts);
          return (
            <li key={r.id}>
              <Link
                href={`/recordings/${r.id}`}
                className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-sunken"
              >
                <AudioLines className="size-5 shrink-0 text-red" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">
                    {r.title || t("untitled", { when })}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {r.ownerName} · {r.title ? `${when} · ` : ""}
                    {clock(r.durationSeconds)}
                    {state === "working" ? ` · ${t("state.working")}` : ""}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      <TranscriptWatcher
        ids={list.filter((r) => transcriptState(r.parts) === "working").map((r) => r.id)}
      />
    </section>
  );
}
