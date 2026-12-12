import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { ListCalendarSwitch } from "@/components/planner/list-calendar-switch";
import { ProjectsArchive } from "@/components/projects/projects-archive";
import { ProjectsView } from "@/components/projects/projects-view";
import { istDate } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";
import { loadDirectory } from "@/server/directory";
import { loadProjects, projectTeamChoices } from "@/server/projects";
import { loadSops } from "@/server/sops";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("projects"))("title") };
}

/**
 * Projects for every team (Version 1.4): Project → Tasks → Sub tasks (sub tasks are real
 * tasks). One team at a time (?team=<slug>): the person's own team first; leaders can
 * switch. HODs, the Manager and the Admins create and change projects.
 */
export default async function ProjectsPage({ searchParams }: PageProps<"/tasks/projects">) {
  const me = await getCurrentEmployee();
  const t = await getTranslations("tasks");
  const tp = await getTranslations("projects");
  const tph = await getTranslations("pageHeader");
  const { team: slug, project: focus } = await searchParams;
  const [choices, { people }, sops] = await Promise.all([
    projectTeamChoices(me),
    loadDirectory(),
    loadSops(),
  ]);
  const current =
    choices.teams.find((x) => x.slug === slug) ??
    choices.teams.find((x) => x.id === choices.defaultTeamId);
  const teamId = current?.id ?? null;
  const { canSee, canEdit, projects, archived } = await loadProjects(me, teamId);

  // People who can be given work in this team's projects: its members and HODs.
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
      <PageHeader
        page="projects"
        title={t("title")}
        subtitle={tph("projects")}
        className="mb-4"
        actions={<ListCalendarSwitch current="projects" />}
      />

      {choices.teams.length > 1 && (
        <nav
          aria-label={tp("teamPicker")}
          className="-mx-4 mb-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
        >
          {choices.teams.map((x) => (
            <Link
              key={x.id}
              href={`/tasks/projects?team=${x.slug}`}
              aria-current={x.id === teamId ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 font-semibold whitespace-nowrap",
                x.id === teamId
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      )}

      {!canSee || !current ? (
        <p className="glass rounded-2xl border border-dashed border-line p-8 text-center text-muted">
          {tp("noTeam")}
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {canEdit
              ? tp("teamEditable", { team: current.name })
              : tp("teamReadOnly", { team: current.name })}
          </p>
          <ProjectsView
            key={current.id}
            projects={projects}
            canEdit={canEdit}
            team={team}
            teamId={current.id}
            teamSlug={current.slug}
            sops={sops.filter((s) => !s.archived).map((s) => ({ id: s.id, title: s.title }))}
            names={names}
            today={istDate()}
            meId={me.id}
            focus={typeof focus === "string" ? focus : null}
          />
          <div className="mt-4">
            <ProjectsArchive
              items={archived}
              canEdit={canEdit}
              canPurge={me.accessLevel === "SUPER_ADMIN"}
            />
          </div>
        </>
      )}
    </>
  );
}
