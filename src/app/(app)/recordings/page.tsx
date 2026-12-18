import { AudioLines, FileText, Mic } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { MeetingRecorder } from "@/components/recordings/meeting-recorder";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { TeamTag } from "@/components/ui/team-tag";
import { IST_TIME_ZONE } from "@/lib/dates";
import { clock, joinTranscript, transcriptState } from "@/lib/recordings";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
import { loadRecordings } from "@/server/recordings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("recordings"))("title") };
}

/**
 * Meeting recordings (owner, 2026-12-17): a big Record button, then two "folders" —
 * Recordings and Transcripts — with everything the person's department recorded.
 */
export default async function RecordingsPage({ searchParams }: PageProps<"/recordings">) {
  const { tab } = await searchParams;
  const showTranscripts = tab === "transcripts";
  const t = await getTranslations("recordings");
  const format = await getFormatter();
  const [all, { teams }] = await Promise.all([loadRecordings(), loadDirectory()]);
  const list = showTranscripts ? all.filter((r) => r.parts.length > 0) : all;
  const teamName = (id: string) => teams.find((x) => x.id === id);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader page="notes" title={t("title")} subtitle={t("subtitle")} />
      {/* Recording happens on phones only (owner, 2026-12-18); computers see the files. */}
      <div className="lg:hidden">
        <MeetingRecorder />
      </div>

      <nav aria-label={t("folders")} className="grid grid-cols-2 gap-3">
        {[
          { key: "recordings", href: "/recordings", Icon: AudioLines, active: !showTranscripts },
          {
            key: "transcripts",
            href: "/recordings?tab=transcripts",
            Icon: FileText,
            active: showTranscripts,
          },
        ].map(({ key, href, Icon, active }) => (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-14 items-center justify-center gap-2 rounded-2xl border font-semibold",
              active
                ? "border-ink bg-ink text-ink-foreground"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            <Icon className="size-5" aria-hidden /> {t(key)}
          </Link>
        ))}
      </nav>

      {list.length === 0 ? (
        <EmptyState icon={Mic} title={t("empty")} hint={t("emptyHint")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((r) => {
            const state = transcriptState(r.parts);
            return (
              <li
                key={r.id}
                className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs"
              >
                <Link
                  href={`/recordings/${r.id}${showTranscripts ? "#transcript" : ""}`}
                  className="-m-2 flex flex-col gap-2 rounded-xl p-2 hover:bg-sunken"
                >
                  <span className="flex items-start gap-3">
                    {showTranscripts ? (
                      <FileText className="mt-0.5 size-5 shrink-0 text-ink" aria-hidden />
                    ) : (
                      <AudioLines className="mt-0.5 size-5 shrink-0 text-red" aria-hidden />
                    )}
                    <span className="flex-1 font-semibold">
                      {r.title ||
                        t("untitled", {
                          when: format.dateTime(new Date(r.startedAt), {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: IST_TIME_ZONE,
                          }),
                        })}
                    </span>
                    <span className="text-sm text-muted tabular-nums">
                      {clock(r.durationSeconds)}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    <span>{r.ownerName}</span>
                    <span aria-hidden>·</span>
                    <span>
                      {format.dateTime(new Date(r.startedAt), {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: IST_TIME_ZONE,
                      })}
                    </span>
                    {r.teamIds.map((id) => {
                      const team = teamName(id);
                      return team && !team.isHidden ? (
                        <TeamTag key={id} id={id} name={team.name} />
                      ) : null;
                    })}
                    <span
                      className={cn(
                        "ml-auto rounded-full px-2 py-0.5 text-xs font-semibold",
                        state === "done" &&
                          "bg-[color-mix(in_srgb,var(--green)_15%,transparent)] text-green",
                        state === "working" && "bg-sunken text-muted",
                        state === "partial" &&
                          "bg-[color-mix(in_srgb,var(--red)_12%,transparent)] text-red",
                        state === "empty" && "bg-sunken text-muted",
                      )}
                    >
                      {t(`state.${state}`)}
                    </span>
                  </span>
                </Link>
                {/* The content itself, right in the folder (owner, 2026-12-18: "I can
                    only see the file name… no content"). */}
                {showTranscripts ? (
                  <div className="max-h-80 overflow-y-auto rounded-xl bg-sunken p-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {joinTranscript(r.parts) ||
                      (state === "working" ? t("transcriptWorking") : t("transcriptNone"))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {r.parts.map((part, i) => (
                      <div key={part.id} className="flex items-center gap-3">
                        {r.parts.length > 1 && (
                          <span className="w-12 shrink-0 text-xs font-semibold text-muted tabular-nums">
                            {clock(
                              r.parts.slice(0, i).reduce((sum, x) => sum + x.durationSeconds, 0),
                            )}
                          </span>
                        )}
                        {/* preload="none": nothing is fetched until Play is pressed. */}
                        <audio
                          controls
                          preload="none"
                          src={`/api/recordings/audio?part=${part.id}`}
                          className="h-10 w-full"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
