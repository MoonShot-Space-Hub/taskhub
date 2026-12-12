import { KanbanSquare } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadMyTrackers } from "@/server/trackers";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trackers"))("title") };
}

/** Team trackers I can use (Content, Sales leads, Student support…). */
export default async function TrackersPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("trackers");
  const [trackers, { teams }] = await Promise.all([loadMyTrackers(me.id), loadDirectory()]);
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "";

  return (
    <>
      <PageHeader page="trackers" title={t("title")} subtitle={t("intro")} className="mb-4" />
      {trackers.length === 0 ? (
        <p className="glass rounded-2xl border border-dashed border-line p-8 text-center text-muted">
          {t("none")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {trackers.map((x) => (
            <li key={x.id}>
              <Link
                href={`/trackers/${x.slug}`}
                className="glass flex h-full flex-col gap-2 rounded-2xl border border-l-4 border-line border-l-ink p-4 shadow-xs hover:bg-sunken"
              >
                <span className="flex items-center gap-2 text-lg font-bold">
                  <KanbanSquare className="size-5 text-ink" aria-hidden /> {x.name}
                </span>
                <span className="text-sm text-muted">{teamName(x.teamId)}</span>
                <span className="mt-auto flex gap-4 text-sm font-semibold">
                  <span>{t("openCount", { count: x.open })}</span>
                  {x.mine > 0 && (
                    <span className="text-ink">{t("mineCount", { count: x.mine })}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
