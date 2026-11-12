import { ArrowLeft, MapPin, Repeat, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { MeetingActions } from "@/components/planner/meeting-actions";
import { IST_TIME_ZONE } from "@/lib/dates";
import { isTopLevel } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadMeeting } from "@/server/meetings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("meetings"))("title") };
}

/** One meeting: when, where, Join, who is coming, my answer, notes. */
export default async function MeetingPage({ params }: PageProps<"/meetings/[id]">) {
  const { id } = await params;
  const me = await getCurrentEmployee();
  const t = await getTranslations("meetings");
  const tp = await getTranslations("planner");
  const format = await getFormatter();
  const meeting = await loadMeeting(id); // null unless invited (RLS)
  if (!meeting) notFound();
  const { people } = await loadDirectory();
  const nameOf = (pid: string) => people.find((p) => p.id === pid)?.name ?? "—";

  const when = `${format.dateTime(new Date(meeting.startsAt), {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: IST_TIME_ZONE,
  })} – ${format.dateTime(new Date(meeting.endsAt), {
    hour: "numeric",
    minute: "2-digit",
    timeZone: IST_TIME_ZONE,
  })}`;
  const myResponse = meeting.attendees.find((a) => a.employeeId === me.id)?.response ?? null;
  const order = { yes: 0, maybe: 1, pending: 2, no: 3 } as const;
  const attendees = [...meeting.attendees].sort((a, b) => order[a.response] - order[b.response]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <header className="flex items-start gap-2">
        <Link
          href="/tasks/calendar"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToCalendar")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold break-words lg:text-3xl">{meeting.title}</h1>
          <p className="mt-1 font-medium">{when}</p>
          {meeting.cancelled && <p className="mt-1 font-semibold text-red">{t("cancelled")}</p>}
          <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
            {meeting.place && (
              <span>
                <MapPin className="mr-1 inline size-4" aria-hidden />
                {meeting.place}
              </span>
            )}
            {meeting.repeat !== "none" && (
              <span>
                <Repeat className="mr-1 inline size-4" aria-hidden />
                {t(`repeats.${meeting.repeat}`)}
              </span>
            )}
            <span>{t("organiser", { name: nameOf(meeting.createdBy) })}</span>
          </p>
        </div>
      </header>

      {meeting.link && !meeting.cancelled && (
        <a
          href={meeting.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-green px-6 text-lg font-semibold text-white"
        >
          <Video className="size-5" aria-hidden />
          {tp("join")}
        </a>
      )}

      {meeting.agenda && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-1 font-semibold">{t("agenda")}</h2>
          <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{meeting.agenda}</p>
        </section>
      )}

      <MeetingActions
        meetingId={meeting.id}
        myResponse={myResponse}
        isOrganiser={meeting.createdBy === me.id || isTopLevel(me)}
        cancelled={meeting.cancelled}
        notes={meeting.notes}
      />

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <h2 className="border-b border-line px-4 py-2.5 font-semibold">
          {t("people", { count: attendees.length })}
        </h2>
        <ul className="divide-y divide-line">
          {attendees.map((a) => (
            <li key={a.employeeId} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span>{nameOf(a.employeeId)}</span>
              <span
                className={
                  a.response === "yes"
                    ? "font-semibold text-green"
                    : a.response === "no"
                      ? "font-semibold text-red"
                      : "text-muted"
                }
              >
                {a.response === "pending" ? tp("notAnswered") : tp(`response.${a.response}`)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
