import { CalendarDays, History, List } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/** Tasks tab: List | Calendar | History. */
export async function ListCalendarSwitch({
  current,
}: {
  current: "list" | "calendar" | "history";
}) {
  const t = await getTranslations("planner");
  const item = (key: "list" | "calendar" | "history", href: string, Icon: typeof List) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold",
        current === key ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-text",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {t(key)}
    </Link>
  );
  return (
    <nav aria-label={t("viewSwitch")} className="inline-flex rounded-xl bg-sunken p-1">
      {item("list", "/tasks", List)}
      {item("calendar", "/tasks/calendar", CalendarDays)}
      {item("history", "/tasks/history", History)}
    </nav>
  );
}
