import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatsTemplateBuilder } from "@/components/stats/template-builder";
import { getCurrentEmployee } from "@/lib/session";
import { canReviewStats } from "@/lib/stats";
import { loadDirectory } from "@/server/directory";
import {
  countStatsSent,
  loadLeadAllotments,
  loadStatsTemplateHistory,
  loadStatsTemplates,
  statsTemplateTeamsFor,
} from "@/server/stats";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("stats"))("templateTitle") };
}

/**
 * MV Stats: a team's reporting templates — a team may have several (owner, 2026-12-12:
 * e.g. "Daily Calls" and "Events"). `?team=` picks the team, `?template=` one of its
 * templates (`new` for a fresh one); the default is the team's first active template,
 * or a new one when it has none yet. The HOD's / Manager's / Admin's setup screen.
 */
export default async function StatsTemplatePage({ searchParams }: PageProps<"/stats/template">) {
  const { team, template: templateParam } = await searchParams;
  const me = await getCurrentEmployee();
  const { teams, people } = await loadDirectory();
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const myTeamIds = statsTemplateTeamsFor(
    me,
    visibleTeams.map((x) => x.id),
  );
  if (myTeamIds.length === 0) notFound();
  const teamId = (typeof team === "string" && myTeamIds.includes(team) ? team : myTeamIds[0])!;
  const templates = await loadStatsTemplates(teamId, { includeArchived: true });
  const isNew = templateParam === "new";
  const template = isNew
    ? null
    : (templates.find((x) => x.id === templateParam) ??
      templates.find((x) => !x.archived) ??
      templates[0] ??
      null);
  const [history, allotments] = template
    ? await Promise.all([loadStatsTemplateHistory(template.id), loadLeadAllotments(template.id)])
    : [[], {}];
  // Super Admin only: an archived template with no stats sent may be deleted forever.
  const deleteForever =
    template?.archived && me.accessLevel === "SUPER_ADMIN"
      ? (await countStatsSent(template.id)) === 0
        ? ("yes" as const)
        : ("hasStats" as const)
      : null;
  const roster = people
    .filter(
      (p) =>
        p.active && !p.isHidden && (p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ id: p.id, name: p.name }));
  const teamChoices = myTeamIds.map((id) => ({
    id,
    name: visibleTeams.find((x) => x.id === id)?.name ?? "—",
  }));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <StatsTemplateBuilder
      // A fresh form (and fresh state) for every template picked.
      key={template?.id ?? "new"}
      teamId={teamId}
      teamChoices={teamChoices}
      templates={templates.map((x) => ({ id: x.id, name: x.name, archived: x.archived }))}
      template={template}
      history={history}
      names={names}
      roster={roster}
      allotments={allotments}
      canReview={canReviewStats(me, teamId)}
      deleteForever={deleteForever}
    />
  );
}
