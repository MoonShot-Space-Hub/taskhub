import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TrainingsView } from "@/components/trainings/trainings-view";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadTrainings, mayEditTrainings } from "@/server/trainings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trainings"))("title") };
}

/**
 * Trainings (Version 2.20, owner 2026-11-23): documents, not meetings — the problem it
 * solves, the steps to follow, a PDF / link. Run by the AI Automation team.
 */
export default async function TrainingsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("trainings");
  const [trainings, { teams, people }, canEdit] = await Promise.all([
    loadTrainings(),
    loadDirectory(),
    mayEditTrainings(me),
  ]);
  const visibleTeams = teams.filter((x) => !x.isHidden).map((x) => ({ id: x.id, name: x.name }));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{canEdit ? t("introEditor") : t("intro")}</p>
      <TrainingsView trainings={trainings} teams={visibleTeams} canEdit={canEdit} names={names} />
    </>
  );
}
