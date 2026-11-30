import { ChevronDown } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { doneDate, isOverdue, type TaskRow } from "@/lib/tasks/model";
import { cn } from "@/lib/utils";
import type { DirectoryPerson, Team } from "@/server/directory";
import { TaskCountCell } from "./task-count-cell";

/**
 * The Manager's Tasks list (owner, 2026-11-27): instead of task cards grouped by
 * status, one row per department — HOD name, a dropdown of its employees, and each
 * employee's To do / In progress / Done today / Overdue. `tasks` must NOT be
 * pre-filtered by status (the "open" show-filter would drop done-today tasks) —
 * pass the view/team/label-filtered list from before that filter runs. A single
 * row (the team chip, or a link from elsewhere, already picked one department)
 * opens itself — no point making the Manager expand the one row they already
 * chose (owner, 2026-11-30: "I have already clicked on AI automation team, so
 * there is no need of drop down").
 */
export async function ManagerTeamBreakdown({
  teams,
  people,
  tasks,
  today,
}: {
  teams: Team[];
  people: DirectoryPerson[];
  tasks: TaskRow[];
  today: string;
}) {
  const t = await getTranslations("dash");
  const tl = await getTranslations("taskList");
  const active = people.filter((p) => p.active && !p.isHidden);
  const hodOf = (teamId: string) =>
    active
      .filter((p) => p.leadTeamIds.includes(teamId))
      .map((p) => p.name)
      .join(", ");

  const rows = teams
    .map((team) => {
      const members = active
        .filter((p) => p.mainTeamId === team.id || p.extraTeamIds.includes(team.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      const teamTasks = tasks.filter((x) => x.teamId === team.id);
      return { team, members, teamTasks };
    })
    .filter((r) => r.members.length > 0);

  if (rows.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-muted">
        {tl("empty")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.map(({ team, members, teamTasks }) => (
        <details
          key={team.id}
          open={rows.length === 1}
          className="group glass rounded-2xl border border-line"
        >
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
            <span className="min-w-0">
              <span className="block font-bold">{team.name}</span>
              <span className={cn("block text-sm", hodOf(team.id) ? "text-muted" : "text-haldi")}>
                {hodOf(team.id) || t("noHod")}
              </span>
            </span>
            <ChevronDown
              className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[480px] text-left">
              <thead className="text-sm text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">{t("employee")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("todo")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("inProgress")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("doneToday")}</th>
                  <th className="px-4 py-2 text-right font-medium">{t("overdue")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {members.map((p) => {
                  const theirs = teamTasks.filter((x) => x.ownerId === p.id);
                  const todoTasks = theirs.filter((x) => x.status === "not_started");
                  const inProgressTasks = theirs.filter((x) => x.status === "in_progress");
                  const doneTodayTasks = theirs.filter(
                    (x) => x.status === "done" && doneDate(x) === today,
                  );
                  const overdueTasks = theirs.filter((x) => isOverdue(x, today));
                  return (
                    <tr key={p.id} className="hover:bg-sunken">
                      <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                      <td className="p-0">
                        <TaskCountCell
                          count={todoTasks.length}
                          tasks={todoTasks}
                          label={t("todo")}
                          personName={p.name}
                        />
                      </td>
                      <td className="p-0">
                        <TaskCountCell
                          count={inProgressTasks.length}
                          tasks={inProgressTasks}
                          label={t("inProgress")}
                          personName={p.name}
                        />
                      </td>
                      <td className="p-0">
                        <TaskCountCell
                          count={doneTodayTasks.length}
                          tasks={doneTodayTasks}
                          label={t("doneToday")}
                          personName={p.name}
                        />
                      </td>
                      <td className="p-0">
                        <TaskCountCell
                          count={overdueTasks.length}
                          tasks={overdueTasks}
                          label={t("overdue")}
                          personName={p.name}
                          tone="red"
                          className="px-4"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}
