import { CalendarDays, Columns3, FolderKanban, History, List } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { effectiveLevel } from "@/lib/permissions";
import { canSeeProjects } from "@/lib/projects";
import { getCurrentEmployee } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Tasks tab: [List] Board | Calendar | History | Projects. `query` keeps the task
 * filters when switching Board / Calendar.
 *
 * The Employee, HOD (LEAD) and Manager get just the simplest views — Board,
 * Calendar, Projects — never History, which stays power-user-only (owner,
 * 2026-11-26: "from hod section reduce this only keep 3 which are best... same goes
 * for employee"; owner, 2026-11-27, same reduction for the Manager: "reduce the
 * i[cons] same as employe[e]"). Projects itself is for everyone (Version 1.4:
 * "everyone has Projects", their own teams' projects) — a team that actually works
 * through Projects (the AI & Automation team especially) needs this tab regardless of
 * access level; owner, 2026-11-30, from a screenshot missing it: "add here one option
 * of project". "List" itself is gone for everyone except the Manager (owner,
 * 2026-12-01/02: "remove list from all other access level and make board default for
 * all... dont touch manger level acces") — for the Manager, "List" opens the
 * department breakdown, not a plain list, so it stays exactly as it was; Board is now
 * the default and first tab for every other role. "Table" is gone for everyone too
 * now (owner, 2026-12-02, from a screenshot of HR Admin/Admin/Super Admin's own
 * toolbar: "remove table and import... for employe and hod" — extended on asking to
 * every remaining role that still had it, HR Admin/Admin (Founder)/Super Admin;
 * History stays for them) — `/tasks?layout=table` itself still works if ever opened
 * directly, same as every other "removed from the menu, not deleted" screen in this
 * app.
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
  const isManager = me.accessLevel === "MANAGER";
  const simple = ["MEMBER", "LEAD"].includes(effectiveLevel(me)) || isManager;
  const showProjects = canSeeProjects(me);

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
      {isManager && item("list", `/tasks${query ? `?${query}` : ""}`, List)}
      {item(
        "board",
        isManager
          ? `/tasks?${query ? `${query}&` : ""}layout=board`
          : `/tasks${query ? `?${query}` : ""}`,
        Columns3,
      )}
      {item("calendar", "/tasks/calendar", CalendarDays)}
      {!simple && item("history", "/tasks/history", History)}
      {showProjects && item("projects", "/tasks/projects", FolderKanban)}
    </nav>
  );
}
