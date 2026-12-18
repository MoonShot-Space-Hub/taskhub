import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MeetingList } from "@/components/recordings/meeting-list";
import { MeetingRecorder } from "@/components/recordings/meeting-recorder";
import { PageHeader } from "@/components/ui/page-header";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("recordings"))("title") };
}

/**
 * The phone's Record button opens this: the big recorder, then the recorded meetings
 * by name (the same list Notes shows). Computers use Notes (owner, 2026-12-18).
 */
export default async function RecordingsPage() {
  const t = await getTranslations("recordings");
  return (
    <div className="flex flex-col gap-5">
      <PageHeader page="notes" title={t("title")} subtitle={t("subtitle")} />
      <div className="lg:hidden">
        <MeetingRecorder />
      </div>
      <MeetingList />
    </div>
  );
}
