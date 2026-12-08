import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TrainingsView } from "@/components/trainings/trainings-view";
import { effectiveLevel } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { canPurge } from "@/server/purge";
import { loadTrainingsPage } from "@/server/trainings";
import { loadToolsTeamId } from "@/server/tool-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trainings"))("title") };
}

/**
 * Trainings (Version 2.21, owner 2026-11-23): documents, not meetings — one template with
 * step cards, given to departments / people with a finish-by date, "I've completed it",
 * progress for leaders. Run by the AI Automation team.
 */
export default async function TrainingsPage({ searchParams }: PageProps<"/trainings">) {
  const { open } = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("trainings");
  const [page, { teams, people }, aiTeamId] = await Promise.all([
    loadTrainingsPage(me),
    loadDirectory(),
    loadToolsTeamId(),
  ]);
  const visibleTeams = teams.filter((x) => !x.isHidden).map((x) => ({ id: x.id, name: x.name }));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const choices = people
    .filter((p) => p.active && !p.isHidden)
    .map((p) => ({
      id: p.id,
      name: p.name,
      mainTeamId: p.mainTeamId,
      extraTeamIds: p.extraTeamIds,
      level: effectiveLevel(p),
    }));

  return (
    <>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{page.canEdit ? t("introEditor") : t("intro")}</p>
      <TrainingsView
        page={page}
        teams={visibleTeams}
        people={choices}
        canPurge={canPurge(me, "training", aiTeamId)}
        names={names}
        openId={typeof open === "string" ? open : null}
      />
    </>
  );
}
