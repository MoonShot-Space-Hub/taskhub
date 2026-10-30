import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TrackerView } from "@/components/trackers/tracker-view";
import { istDate } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { canSetUpTracker } from "@/lib/trackers";
import { loadDirectory } from "@/server/directory";
import { loadTracker } from "@/server/trackers";

export async function generateMetadata({
  params,
}: PageProps<"/trackers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadTracker(slug);
  return { title: data?.tracker.name ?? (await getTranslations("trackers"))("title") };
}

/** One team tracker: Board (drag between columns) or Table, add / open items. */
export default async function TrackerPage({ params, searchParams }: PageProps<"/trackers/[slug]">) {
  const { slug } = await params;
  const { item } = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("trackers");
  const [data, { people }] = await Promise.all([loadTracker(slug), loadDirectory()]);
  if (!data) notFound();
  const { tracker, items } = data;

  // Who can do the work: the team's members and HOD.
  const team = people
    .filter(
      (p) =>
        p.active &&
        !p.isHidden &&
        (p.mainTeamId === tracker.teamId ||
          p.extraTeamIds.includes(tracker.teamId) ||
          p.leadTeamIds.includes(tracker.teamId)),
    )
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <p className="mb-1 text-sm">
        <Link href="/trackers" className="text-ink underline">
          {t("allTrackers")}
        </Link>
      </p>
      <TrackerView
        tracker={tracker}
        items={items}
        team={team}
        names={names}
        meId={me.id}
        today={istDate()}
        canSetUp={canSetUpTracker(me, tracker.teamId)}
        openItemId={typeof item === "string" ? item : null}
      />
    </>
  );
}
