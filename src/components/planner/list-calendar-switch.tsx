import { CalendarDays, FolderKanban, History, List } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { canSeeProjects } from "@/lib/projects";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

/** Tasks tab: List | Calendar | History (| Projects for the AI Automation team and leaders). */
export async function ListCalendarSwitch({
  current,
}: {
  current: "list" | "calendar" | "history" | "projects";
}) {
  const t = await getTranslations("planner");
  const me = await getCurrentEmployee();
  const { data: setting } = await (
    await createSessionClient()
  )
    .from("app_settings")
    .select("value")
    .eq("key", "projects_team")
    .maybeSingle();
  const showProjects = canSeeProjects(
    me,
    typeof setting?.value === "string" ? setting.value : null,
  );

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
      {item("list", "/tasks", List)}
      {item("calendar", "/tasks/calendar", CalendarDays)}
      {item("history", "/tasks/history", History)}
      {showProjects && item("projects", "/tasks/projects", FolderKanban)}
    </nav>
  );
}
