import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { projectColorClass } from "@/components/ui";
import { getCurrentUser, getProject, getProjectTasks, getTeamMembers } from "@/lib/data";
import { Board } from "./board";
import { ProjectSettings } from "./project-settings";

export async function generateMetadata({ params }: PageProps<"/projects/[id]">): Promise<Metadata> {
  const project = await getProject((await params).id);
  return { title: project?.name ?? "Project" };
}

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const { task } = await searchParams;

  const project = await getProject(id);
  if (!project) notFound();

  const [user, tasks, members] = await Promise.all([
    getCurrentUser(),
    getProjectTasks(project.id),
    getTeamMembers(project.team_id),
  ]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`h-3 w-3 rounded-full ${projectColorClass[project.color]}`} />
            <h1 className="truncate text-2xl font-semibold tracking-tight">{project.name}</h1>
          </div>
          {project.description && (
            <p className="mt-1 max-w-2xl text-sm text-muted">{project.description}</p>
          )}
        </div>
        <ProjectSettings project={project} />
      </div>

      <Board
        projectId={project.id}
        tasks={tasks}
        members={members}
        currentUserId={user.id}
        initialTaskId={typeof task === "string" ? task : null}
      />
    </>
  );
}
