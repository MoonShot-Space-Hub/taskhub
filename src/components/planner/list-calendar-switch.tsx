import { CalendarDays, Columns3, FolderKanban, History, List, Table2 } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { effectiveLevel } from "@/lib/permissions";
import { canSeeProjects } from "@/lib/projects";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Tasks tab: List | Board | Table | Calendar | History | Projects. `query` keeps the task filters when switching List / Board / Table.
 *
 * The Employee, HOD (LEAD) and Manager get just the three simplest views — List,
 * Board, Calendar — never Table, History or Projects (owner, 2026-11-26: "from hod
 * section reduce this only keep 3 which are best... same goes for employee"; owner,
 * 2026-11-27, same reduction for the Manager: "reduce the i[cons] same as employe[e]").
 * HR Admin, Admin (Founder) and Super Admin keep all six.
 */
export async function ListCalendarSwitch({
  current,
  query = "",
}: {
  current: "list" | "board" | "table" | "calendar" | "history" | "projects";
  query?: string;
}) {
  const t = await getTranslations("planner");
  const me = await getCurrentEmployee();
  const simple = ["MEMBER", "LEAD"].includes(effectiveLevel(me)) || me.accessLevel === "MANAGER";
  // Version 1.4: everyone has Projects (their own teams' projects).
  const showProjects = !simple && canSeeProjects(me);

  const item = (key: typeof current, href: string, Icon: typeof List) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold sm:px-3 sm:text-base",
        current === key ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-text",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {t(key)}
    </Link>
  );
  return (
    <nav aria-label={t("viewSwitch")} className="inline-flex flex-wrap rounded-xl bg-sunken p-1">
      {item("list", `/tasks${query ? `?${query}` : ""}`, List)}
      {item("board", `/tasks?${query ? `${query}&` : ""}layout=board`, Columns3)}
      {!simple && item("table", `/tasks?${query ? `${query}&` : ""}layout=table`, Table2)}
      {item("calendar", "/tasks/calendar", CalendarDays)}
      {!simple && item("history", "/tasks/history", History)}
      {showProjects && item("projects", "/tasks/projects", FolderKanban)}
    </nav>
  );
}
