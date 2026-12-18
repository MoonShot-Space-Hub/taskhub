import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatsTemplateBuilder } from "@/components/stats/template-builder";
import { TemplateHistory } from "@/components/stats/template-history";
import { getCurrentEmployee } from "@/lib/session";
import { canReviewStats, canSeeTeamStats, type StatsTemplateStatus } from "@/lib/stats";
import { loadDirectory } from "@/server/directory";
import {
  countStatsSent,
  loadLeadAllotments,
  loadStatsReport,
  type StatsReport,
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
  const { team, template: templateParam, view } = await searchParams;
  const me = await getCurrentEmployee();
  const { teams, people } = await loadDirectory();
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const myTeamIds = statsTemplateTeamsFor(
    me,
    visibleTeams.map((x) => x.id),
  );
  if (myTeamIds.length === 0) notFound();
  const teamId = (typeof team === "string" && myTeamIds.includes(team) ? team : myTeamIds[0])!;
  const teamChoices = myTeamIds.map((id) => ({
    id,
    name: visibleTeams.find((x) => x.id === id)?.name ?? "—",
  }));
  const templates = await loadStatsTemplates(teamId, { includeArchived: true });

  // Template history (owner, 2026-12-16): every template's full report — running
  // first, then not started, then ended (latest end first).
  if (view === "history") {
    const reports = canSeeTeamStats(me, teamId)
      ? (await Promise.all(templates.map((x) => loadStatsReport(me, teamId, x.id, people)))).filter(
          (r): r is StatsReport => r !== null,
        )
      : [];
    const order: Record<StatsTemplateStatus, number> = { running: 0, upcoming: 1, ended: 2 };
    reports.sort(
      (a, b) =>
        order[a.meta.status] - order[b.meta.status] ||
        (b.meta.endDate ?? b.to).localeCompare(a.meta.endDate ?? a.to),
    );
    return <TemplateHistory teamId={teamId} teamChoices={teamChoices} reports={reports} />;
  }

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
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <BackLink href="/me" />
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
    </>
  );
}
