import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { istDate } from "@/lib/dates";
import { workingDaysInclusive } from "@/lib/projects";
import { getCurrentEmployee } from "@/lib/session";
import { buildXlsx } from "@/lib/xlsx";
import { loadDirectory } from "@/server/directory";
import { loadProjects, projectTeamChoices } from "@/server/projects";
import { loadWorkCalendar } from "@/server/work-calendar";

/**
 * Excel of Projects in the AI Automation team's own column order:
 *   Projects: SR NO · PROJECT · TASKS · OWNER · STATUS · SD · ED · NOD · DATE
 *   Work:     TEAM · DATE · SR NO · PROJECT · TASKS · SUB TASKS · SD · ED · NOD · STATUS · DONE BY
 */
export async function GET(request: Request) {
  const me = await getCurrentEmployee();
  // ?team=<slug> — the team shown on the Projects page (default: the person's own).
  const choices = await projectTeamChoices(me);
  const slug = new URL(request.url).searchParams.get("team");
  const teamId = choices.teams.find((x) => x.slug === slug)?.id ?? choices.defaultTeamId;
  const { canSee, projects } = await loadProjects(me, teamId);
  if (!canSee) return new NextResponse(null, { status: 404 });
  const ts = await getTranslations("status");
  const [{ teams, people }, calendar] = await Promise.all([loadDirectory(), loadWorkCalendar()]);
  const name = (id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? "") : "");
  const teamName = teams.find((x) => x.id === teamId)?.name ?? "";

  const projectRows = projects.flatMap((p) =>
    p.tasks.length
      ? p.tasks.map((task) => [
          p.srNo,
          p.name,
          task.title,
          name(task.ownerId || p.ownerId),
          ts(task.status),
          task.startDate ?? "",
          task.endDate ?? "",
          workingDaysInclusive(task.startDate, task.endDate, calendar),
          istDate(new Date(task.createdAt)),
        ])
      : [
          [
            p.srNo,
            p.name,
            "",
            name(p.ownerId),
            ts(p.status),
            p.startDate ?? "",
            p.endDate ?? "",
            workingDaysInclusive(p.startDate, p.endDate, calendar),
            istDate(new Date(p.createdAt)),
          ],
        ],
  );
  const workRows = projects.flatMap((p) =>
    p.tasks.flatMap((task) =>
      task.subTasks.map((s) => [
        teamName,
        istDate(new Date(s.createdAt)),
        p.srNo,
        p.name,
        task.title,
        s.title,
        s.startDate ?? "",
        s.endDate,
        workingDaysInclusive(s.startDate, s.endDate, calendar),
        ts(s.status),
        name(s.ownerId),
      ]),
    ),
  );

  const bytes = buildXlsx([
    {
      name: "Projects",
      rows: [
        ["SR NO", "PROJECT", "TASKS", "OWNER", "STATUS", "SD", "ED", "NOD", "DATE"],
        ...projectRows,
      ],
    },
    {
      name: "Work",
      rows: [
        [
          "TEAM",
          "DATE",
          "SR NO",
          "PROJECT",
          "TASKS",
          "SUB TASKS",
          "SD",
          "ED",
          "NOD",
          "STATUS",
          "DONE BY",
        ],
        ...workRows,
      ],
    },
  ]);
  const today = istDate(); // India date, not UTC (was a day behind before 05:30)
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="MV-Connect-Projects-${today}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
