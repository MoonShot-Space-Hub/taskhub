import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatsReview } from "@/components/stats/stats-review";
import { istDate } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { canReviewStats } from "@/lib/stats";
import { loadDirectory } from "@/server/directory";
import { loadStatsDayReview } from "@/server/stats";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("stats"))("reviewTitle") };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * MV Stats: the HOD's daily check (owner, 2026-12-12: "before going live Sagar must
 * approve from his dashboard... editable, then approve"). One team + template + day:
 * every person's numbers (editable), "On leave", leads, then Approve — only approved
 * days are shown to Management. `?team=&template=&date=&campaign=`.
 */
export default async function StatsReviewPage({ searchParams }: PageProps<"/stats/review">) {
  const params = await searchParams;
  const me = await getCurrentEmployee();
  const { teams, people } = await loadDirectory();
  const myTeams = teams
    .filter((x) => !x.isHidden && canReviewStats(me, x.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (myTeams.length === 0) notFound();

  const teamParam = one(params.team);
  const teamId = (myTeams.find((x) => x.id === teamParam) ?? myTeams[0])!.id;
  const today = istDate();
  const dateParam = one(params.date);
  const date = dateParam && DATE_RE.test(dateParam) && dateParam <= today ? dateParam : today;
  const roster = people
    .filter(
      (p) =>
        p.active && !p.isHidden && (p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const review = await loadStatsDayReview(
    me,
    teamId,
    one(params.template) ?? null,
    date,
    one(params.campaign) ?? null,
    roster.map((p) => p.id),
  );

  return (
    <>
      <BackLink href="/" />
      <StatsReview
        // Fresh row drafts whenever a different day, template or campaign is picked.
        key={`${teamId}-${review?.template.id ?? ""}-${date}-${review?.campaign ?? ""}`}
        teamId={teamId}
        teamChoices={myTeams.map((x) => ({ id: x.id, name: x.name }))}
        today={today}
        date={date}
        review={review}
        names={Object.fromEntries(people.map((p) => [p.id, p.name]))}
      />
    </>
  );
}
