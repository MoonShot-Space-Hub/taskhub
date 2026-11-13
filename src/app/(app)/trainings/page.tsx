import { GraduationCap, MapPin, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { NewTrainingButton } from "@/components/trainings/new-training-button";
import { Card } from "@/components/ui/card";
import { IST_TIME_ZONE, nowMs } from "@/lib/dates";
import { isSuperAdmin } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
import { loadTrainings, type Meeting } from "@/server/meetings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trainings"))("title") };
}

/**
 * Trainings (Version 2.10): sessions the Super Admin runs for departments. Everyone sees
 * the trainings they're invited to; the Super Admin schedules them and marks attendance.
 */
export default async function TrainingsPage({ searchParams }: PageProps<"/trainings">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("trainings");
  const format = await getFormatter();
  const { team } = await searchParams;
  const [trainings, { teams }] = await Promise.all([loadTrainings(), loadDirectory()]);
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const usedTeams = [...new Set(trainings.flatMap((m) => m.teamIds))]
    .map((id) => ({ id, name: teamName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const filter = typeof team === "string" && usedTeams.some((x) => x.id === team) ? team : null;
  const shown = trainings.filter((m) => !filter || m.teamIds.includes(filter));
  const now = nowMs();
  const upcoming = shown
    .filter((m) => !m.cancelled && new Date(m.endsAt).getTime() >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = shown.filter((m) => m.cancelled || new Date(m.endsAt).getTime() < now);
  const superAdmin = isSuperAdmin(me);

  const when = (m: Meeting) =>
    format.dateTime(new Date(m.startsAt), {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: IST_TIME_ZONE,
    });
  const status = (m: Meeting) => {
    const invited = m.attendees.filter((a) => a.employeeId !== m.createdBy);
    if (m.cancelled) return { text: t("cancelled"), tone: "text-red" };
    if (superAdmin || m.createdBy === me.id) {
      const done = invited.filter((a) => a.attended === true).length;
      return { text: t("attendedCount", { done, total: invited.length }), tone: "text-muted" };
    }
    const mine = m.attendees.find((a) => a.employeeId === me.id)?.attended;
    if (mine === true) return { text: t("attended"), tone: "text-green" };
    if (mine === false) return { text: t("absent"), tone: "text-red" };
    return {
      text: new Date(m.endsAt).getTime() >= now ? t("upcoming") : t("notMarked"),
      tone: "text-muted",
    };
  };

  const card = (m: Meeting) => {
    const s = status(m);
    return (
      <li key={m.id}>
        <Link
          href={`/meetings/${m.id}`}
          className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-xs hover:bg-sunken"
        >
          <span className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink">
              <GraduationCap className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold [overflow-wrap:anywhere]">{m.title}</span>
              <span className="block text-sm text-muted">{when(m)}</span>
            </span>
          </span>
          <span className="flex flex-wrap gap-1.5">
            {m.teamIds.map((id) => (
              <span key={id} className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold">
                {teamName(id)}
              </span>
            ))}
          </span>
          <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {m.link && (
              <span className="inline-flex items-center gap-1 text-muted">
                <Video className="size-4" aria-hidden /> {t("online")}
              </span>
            )}
            {m.place && (
              <span className="inline-flex min-w-0 items-center gap-1 text-muted">
                <MapPin className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{m.place}</span>
              </span>
            )}
            <span className={cn("ml-auto font-semibold", s.tone)}>{s.text}</span>
          </span>
        </Link>
      </li>
    );
  };

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
      active ? "border-ink bg-ink text-ink-foreground" : "border-line bg-surface hover:bg-sunken",
    );

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
          <p className="mt-1 text-muted">{superAdmin ? t("introAdmin") : t("intro")}</p>
        </div>
        {superAdmin && <NewTrainingButton />}
      </header>

      {usedTeams.length > 1 && (
        <nav
          aria-label={t("byDepartment")}
          className="-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
        >
          <Link href="/trainings" className={chip(!filter)}>
            {t("allDepartments")}
          </Link>
          {usedTeams.map((x) => (
            <Link key={x.id} href={`/trainings?team=${x.id}`} className={chip(filter === x.id)}>
              {x.name}
            </Link>
          ))}
        </nav>
      )}

      <section aria-labelledby="upcoming" className="flex flex-col gap-2">
        <h2 id="upcoming" className="px-1 text-sm font-bold tracking-wide text-muted uppercase">
          {t("upcomingTitle")} ({upcoming.length})
        </h2>
        {upcoming.length === 0 ? (
          <Card className="text-muted">{superAdmin ? t("noneAdmin") : t("none")}</Card>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {upcoming.map(card)}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past" className="flex flex-col gap-2">
          <h2 id="past" className="px-1 text-sm font-bold tracking-wide text-muted uppercase">
            {t("pastTitle")} ({past.length})
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {past.map(card)}
          </ul>
        </section>
      )}
    </div>
  );
}
