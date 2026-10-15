import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, projectColorClass } from "@/components/ui";
import { getCurrentTeam, getProjects } from "@/lib/data";
import { ProjectForm } from "./project-form";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const team = await getCurrentTeam();
  const projects = await getProjects(team.id);

  return (
    <>
      <PageHeader title="Projects" description={`Everything ${team.name} is working on.`} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-3 sm:grid-cols-2">
          {projects.length === 0 && (
            <Card className="p-6 text-sm text-muted sm:col-span-2">
              No projects yet. Create your first one to start adding tasks.
            </Card>
          )}
          {projects.map((p) => {
            const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
            return (
              <Link key={p.id} href={`/projects/${p.id}`}>
                <Card className="h-full p-5 transition hover:border-accent/50">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${projectColorClass[p.color]}`} />
                    <h2 className="truncate font-semibold">{p.name}</h2>
                  </div>
                  {p.description && (
                    <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>
                  )}
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-2 text-xs tabular-nums text-muted">
                    {p.done} of {p.total} tasks done
                  </p>
                </Card>
              </Link>
            );
          })}
        </div>

        <Card className="h-fit p-5">
          <h2 className="mb-4 font-semibold">New project</h2>
          <ProjectForm />
        </Card>
      </div>
    </>
  );
}
