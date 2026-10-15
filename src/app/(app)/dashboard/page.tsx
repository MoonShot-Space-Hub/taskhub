import type { Metadata } from "next";
import Link from "next/link";
import {
  Avatar,
  Card,
  PageHeader,
  displayName,
  priorityClass,
  projectColorClass,
} from "@/components/ui";
import {
  getCurrentTeam,
  getCurrentUser,
  getProjects,
  getTeamMembers,
  getTeamTasks,
  type TaskWithProject,
} from "@/lib/data";
import { completedWithinDays, formatDue, isOverdue } from "@/lib/dates";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const team = await getCurrentTeam();
  const [tasks, projects, members] = await Promise.all([
    getTeamTasks(team.id),
    getProjects(team.id),
    getTeamMembers(team.id),
  ]);

  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter(isOverdue);
  const doneThisWeek = tasks.filter((t) => completedWithinDays(t, 7));
  const mine = open.filter((t) => t.assignee_id === user.id);

  const stats = [
    { label: "Open tasks", value: open.length },
    { label: "In progress", value: tasks.filter((t) => t.status === "in_progress").length },
    { label: "Overdue", value: overdue.length, alert: overdue.length > 0 },
    { label: "Done in last 7 days", value: doneThisWeek.length },
  ];

  const workload = members
    .map((m) => ({
      member: m,
      open: open.filter((t) => t.assignee_id === m.user_id).length,
      overdue: overdue.filter((t) => t.assignee_id === m.user_id).length,
    }))
    .sort((a, b) => b.open - a.open);
  const maxLoad = Math.max(1, ...workload.map((w) => w.open));
  const unassigned = open.filter((t) => !t.assignee_id).length;

  return (
    <>
      <PageHeader title={team.name} description="Where every project stands right now." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-sm text-muted">{s.label}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${s.alert ? "text-danger" : ""}`}>
              {s.value}
            </p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">My open tasks</h2>
          <TaskList tasks={mine} empty="Nothing assigned to you. Nice." />
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">Overdue</h2>
          <TaskList
            tasks={overdue}
            empty="No overdue tasks."
            assigneeName={(id) => displayName(members.find((m) => m.user_id === id)?.profile)}
          />
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">Project progress</h2>
          {projects.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              No projects yet.{" "}
              <Link href="/projects" className="text-accent hover:underline">
                Create one
              </Link>
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-4">
              {projects.map((p) => {
                const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                return (
                  <li key={p.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                      <Link href={`/projects/${p.id}`} className="flex min-w-0 items-center gap-2 hover:underline">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${projectColorClass[p.color]}`} />
                        <span className="truncate font-medium">{p.name}</span>
                      </Link>
                      <span className="shrink-0 tabular-nums text-muted">
                        {p.done}/{p.total} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">Who&apos;s working on what</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {workload.map(({ member, open: count, overdue: late }) => (
              <li key={member.user_id} className="flex items-center gap-3 text-sm">
                <Avatar name={displayName(member.profile)} size="sm" />
                <span className="w-28 truncate sm:w-36">{displayName(member.profile)}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${(count / maxLoad) * 100}%` }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right tabular-nums text-muted">
                  {count} open{late > 0 && <span className="text-danger"> · {late} late</span>}
                </span>
              </li>
            ))}
            {unassigned > 0 && (
              <li className="text-sm text-muted">{unassigned} open tasks have no one assigned.</li>
            )}
          </ul>
        </Card>
      </div>
    </>
  );
}

function TaskList({
  tasks,
  empty,
  assigneeName,
}: {
  tasks: TaskWithProject[];
  empty: string;
  assigneeName?: (id: string | null) => string;
}) {
  if (tasks.length === 0) return <p className="mt-3 text-sm text-muted">{empty}</p>;

  return (
    <ul className="mt-3 divide-y divide-border">
      {tasks.slice(0, 8).map((t) => (
        <li key={t.id}>
          <Link
            href={`/projects/${t.project.id}?task=${t.id}`}
            className="flex items-center gap-3 py-2.5 text-sm hover:opacity-80"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${projectColorClass[t.project.color]}`} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{t.title}</span>
              <span className="block truncate text-xs text-muted">
                {t.project.name}
                {assigneeName && ` · ${assigneeName(t.assignee_id)}`}
              </span>
            </span>
            <span className={`rounded px-1.5 py-0.5 text-xs ${priorityClass[t.priority]}`}>
              {t.priority}
            </span>
            {t.due_date && (
              <span className={`w-16 shrink-0 text-right text-xs ${isOverdue(t) ? "text-danger" : "text-muted"}`}>
                {formatDue(t.due_date)}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
