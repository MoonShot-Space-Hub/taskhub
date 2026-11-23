import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TrainingsView } from "@/components/trainings/trainings-view";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadTrainingsPage } from "@/server/trainings";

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
  const [page, { teams, people }] = await Promise.all([loadTrainingsPage(me), loadDirectory()]);
  const visibleTeams = teams.filter((x) => !x.isHidden).map((x) => ({ id: x.id, name: x.name }));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const choices = people
    .filter((p) => p.active && !p.isHidden)
    .map((p) => ({
      id: p.id,
      name: p.name,
      mainTeamId: p.mainTeamId,
      extraTeamIds: p.extraTeamIds,
    }));

  return (
    <>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{page.canEdit ? t("introEditor") : t("intro")}</p>
      <TrainingsView
        page={page}
        teams={visibleTeams}
        people={choices}
        names={names}
        openId={typeof open === "string" ? open : null}
      />
    </>
  );
}
