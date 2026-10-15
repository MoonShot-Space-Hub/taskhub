import { getLocale, getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { DATE_LOCALE, isLocale } from "@/i18n/config";
import { IST_TIME_ZONE, addDays, istDate, istHour, startOfWeek } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { cn, firstName } from "@/lib/utils";

// Home. Phase 1 shows the greeting and the three tiles for the person's own tasks;
// the dashboards per access level arrive in Phase 2.
export default async function HomePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("home");
  const locale = await getLocale();
  const supabase = await createSessionClient();

  const today = istDate();
  const weekStart = startOfWeek(today);
  const open = ["not_started", "in_progress", "blocked", "on_hold"];

  const count = async (query: PromiseLike<{ count: number | null }>) => (await query).count ?? 0;
  const mine = () =>
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("owner_id", me.id);

  const [dueToday, overdue, doneThisWeek] = await Promise.all([
    count(mine().eq("due_date", today).in("status", open)),
    count(mine().lt("due_date", today).in("status", open)),
    // Week = Monday 00:00 India time onwards.
    count(
      mine()
        .eq("status", "done")
        .gte("done_at", new Date(`${weekStart}T00:00:00+05:30`).toISOString())
        .lt("done_at", new Date(`${addDays(weekStart, 7)}T00:00:00+05:30`).toISOString()),
    ),
  ]);

  const hour = istHour();
  const greeting = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const dateText = new Intl.DateTimeFormat(isLocale(locale) ? DATE_LOCALE[locale] : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: IST_TIME_ZONE,
  }).format(new Date());

  const tiles = [
    { label: t("dueToday"), value: dueToday, tone: dueToday > 0 ? "text-haldi" : "" },
    { label: t("overdue"), value: overdue, tone: overdue > 0 ? "text-red" : "" },
    { label: t("doneThisWeek"), value: doneThisWeek, tone: doneThisWeek > 0 ? "text-green" : "" },
  ];

  return (
    <>
      <h1 className="text-2xl font-bold">{t(greeting, { name: firstName(me.name) })}</h1>
      <p className="mt-1 text-muted">{t("today", { date: dateText })}</p>

      <ul className="mt-6 grid grid-cols-3 gap-3">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <Card className="flex h-full flex-col justify-between gap-2 p-3">
              <span className="text-sm leading-tight text-muted">{tile.label}</span>
              <span className={cn("text-3xl font-bold tabular-nums", tile.tone)}>{tile.value}</span>
            </Card>
          </li>
        ))}
      </ul>

      <Card className="mt-6 text-muted">{t("nextUp")}</Card>
    </>
  );
}
