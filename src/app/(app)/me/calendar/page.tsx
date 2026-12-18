import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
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
      <Link
        data-back-link
        href="/me"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader
        page="workCalendar"
        title={t("title")}
        subtitle={canEditWorkCalendar(me) ? t("introEdit") : t("intro")}
        className="mb-4"
      />
      <WorkCalendarView today={istDate()} canEdit={canEditWorkCalendar(me)} notes={notes} />
    </>
  );
}
