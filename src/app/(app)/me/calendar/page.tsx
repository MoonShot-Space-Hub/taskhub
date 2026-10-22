import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { WorkCalendarView } from "@/components/work-calendar-view";
import { istDate } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { canEditWorkCalendar, loadWorkCalendarNotes } from "@/server/work-calendar";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("workCalendar"))("title") };
}

/** Work calendar: Mon–Fri work, weekends off, working Saturdays and holidays marked. */
export default async function WorkCalendarPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("workCalendar");
  const tc = await getTranslations("common");
  const notes = await loadWorkCalendarNotes();
  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{canEditWorkCalendar(me) ? t("introEdit") : t("intro")}</p>
      <WorkCalendarView today={istDate()} canEdit={canEditWorkCalendar(me)} notes={notes} />
    </>
  );
}
