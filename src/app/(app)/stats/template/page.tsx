import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatsTemplateBuilder } from "@/components/stats/template-builder";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadStatsTemplate, loadStatsTemplateHistory, statsTemplateTeamsFor } from "@/server/stats";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("stats"))("templateTitle") };
}

/**
 * MV Stats, part 1: a team's reporting template — the fields its daily stats report
 * has, campaign options, how each field rolls up, which metrics show on Home / in the
 * chat summary, reporting frequency and submission deadline. Submitting against this
 * template (Messages → Submit Stats) and the Employee/HOD Home sections come in a
 * later PR; this page is the HOD's / Manager's / Admin's setup screen.
 */
export default async function StatsTemplatePage({ searchParams }: PageProps<"/stats/template">) {
  const { team } = await searchParams;
  const me = await getCurrentEmployee();
  const { teams, people } = await loadDirectory();
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const myTeamIds = statsTemplateTeamsFor(
    me,
    visibleTeams.map((x) => x.id),
  );
  if (myTeamIds.length === 0) notFound();
  const teamId = (typeof team === "string" && myTeamIds.includes(team) ? team : myTeamIds[0])!;
  const [template, history] = await Promise.all([
    loadStatsTemplate(teamId),
    loadStatsTemplateHistory(teamId),
  ]);
  const teamChoices = myTeamIds.map((id) => ({
    id,
    name: visibleTeams.find((x) => x.id === id)?.name ?? "—",
  }));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <StatsTemplateBuilder
      teamId={teamId}
      teamChoices={teamChoices}
      template={template}
      history={history}
      names={names}
    />
  );
}
