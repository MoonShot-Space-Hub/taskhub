import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import { ProjectsArchive } from "@/components/projects/projects-archive";
import { ProjectsView } from "@/components/projects/projects-view";
import { istDate } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadProjects } from "@/server/projects";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("projects"))("title") };
}

/** Projects (AI Automation): Project → Tasks → Sub tasks (sub tasks are real tasks). */
export default async function ProjectsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("tasks");
  const [{ canSee, canEdit, teamId, projects, archived }, { people }] = await Promise.all([
    loadProjects(me),
    loadDirectory(),
  ]);
  if (!canSee) notFound();
  const team = people
    .filter(
      (p) =>
        p.active &&
        !p.isHidden &&
        teamId !== null &&
        (p.mainTeamId === teamId ||
          p.extraTeamIds.includes(teamId) ||
          p.leadTeamIds.includes(teamId)),
    )
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        <ListCalendarSwitch current="projects" />
      </div>
      <ProjectsView
        projects={projects}
        canEdit={canEdit}
        team={team}
        names={names}
        today={istDate()}
        meId={me.id}
      />
      <div className="mt-4">
        <ProjectsArchive
          items={archived}
          canEdit={canEdit}
          canPurge={me.accessLevel === "SUPER_ADMIN"}
        />
      </div>
    </>
  );
}
