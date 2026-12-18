import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { AudioPlayer } from "@/components/audio-player";
import { RecordingTools } from "@/components/recordings/recording-tools";
import { TeamTag } from "@/components/ui/team-tag";
import { IST_TIME_ZONE } from "@/lib/dates";
import { clock, joinTranscript, transcriptState } from "@/lib/recordings";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { canRenameRecording, loadRecording } from "@/server/recordings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("recordings"))("title") };
}

/** One meeting recording: who, when, the audio pieces and the full transcript. */
export default async function RecordingPage({ params }: PageProps<"/recordings/[id]">) {
  const { id } = await params;
  const [me, recording, { teams }] = await Promise.all([
    getCurrentEmployee(),
    loadRecording(id), // null unless allowed (RLS)
    loadDirectory(),
  ]);
  if (!recording) notFound();
  const t = await getTranslations("recordings");
  const format = await getFormatter();
  const when = format.dateTime(new Date(recording.startedAt), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: IST_TIME_ZONE,
  });
  const transcript = joinTranscript(recording.pieces);
  const state = transcriptState(recording.pieces);
  const mine = recording.ownerId === me.id;
  const canManage = mine || me.accessLevel === "SUPER_ADMIN";
  const starts = recording.pieces.map((_, i) =>
    recording.pieces.slice(0, i).reduce((sum, p) => sum + p.durationSeconds, 0),
  );

  return (
    <div className="flex flex-col gap-5">
      <Link
        data-back-link
        href="/recordings"
        className="flex items-center gap-2 font-semibold text-muted hover:text-text"
      >
        <ArrowLeft className="size-5" aria-hidden /> {t("back")}
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{recording.title || t("untitled", { when })}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>{recording.ownerName}</span>
          <span aria-hidden>·</span>
          <span>{when}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{clock(recording.durationSeconds)}</span>
          {recording.teamIds.map((tid) => {
            const team = teams.find((x) => x.id === tid);
            return team && !team.isHidden ? <TeamTag key={tid} id={tid} name={team.name} /> : null;
          })}
        </p>
      </header>

      <RecordingTools
        recordingId={recording.id}
        title={recording.title}
        fileTitle={recording.title || t("untitled", { when })}
        transcript={transcript}
        pieces={recording.pieces.map((p) => ({ id: p.id, partNo: p.partNo, mime: p.mime }))}
        canRename={canRenameRecording(me, recording.ownerId, recording.teamIds)}
        canManage={canManage}
        canRetry={canManage && state === "partial"}
        transcribing={state === "working"}
      />

      <section id="transcript" className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">{t("transcripts")}</h2>
        <p className="text-sm text-muted">{t(`state.${state}`)}</p>
        {transcript ? (
          <div className="rounded-2xl border border-line bg-surface p-4 text-base leading-relaxed whitespace-pre-wrap">
            {transcript}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-line p-4 text-muted">
            {state === "working" ? t("transcriptWorking") : t("transcriptNone")}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">{t("recordings")}</h2>
        <ul className="flex flex-col gap-2">
          {recording.pieces.map((piece, i) => {
            const from = starts[i] ?? 0;
            const to = from + piece.durationSeconds;
            return (
              <li
                key={piece.id}
                className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-3"
              >
                <span className="text-sm font-semibold text-muted tabular-nums">
                  {clock(from)} – {clock(to)}
                </span>
                {piece.url ? (
                  <AudioPlayer src={piece.url} downloadHref={piece.url} />
                ) : (
                  <span className="text-sm text-muted">{t("audioMissing")}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
