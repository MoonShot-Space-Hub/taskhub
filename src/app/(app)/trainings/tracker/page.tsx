import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadTrainingTracker } from "@/server/trainings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trainingTracker"))("title") };
}

/** Super Admin and Management (FOUNDER/MANAGER) only: every training's
 * completion, worst gaps first — one place instead of opening each training's
 * own card to see its progress. Lives under /trainings rather than /admin since
 * Management doesn't otherwise reach the admin section (canManagePeople doesn't
 * include MANAGER). */
export default async function TrainingTrackerPage() {
  const me = await getCurrentEmployee();
  const rows = await loadTrainingTracker(me);
  if (!rows) notFound();
  const t = await getTranslations("trainingTracker");
  const tc = await getTranslations("common");
  const { teams, people } = await loadDirectory();
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";

  return (
    <>
      <Link
        data-back-link
        href="/trainings"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="adminTrainings" title={t("title")} subtitle={t("intro")} className="mb-4" />

      {rows.length === 0 ? (
        <Card className="text-muted">{t("none")}</Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-semibold [overflow-wrap:anywhere]">{r.title}</p>
                  <p className="shrink-0 text-sm text-muted">
                    {r.teamIds.length ? r.teamIds.map(teamName).join(", ") : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-green"
                      style={{ width: `${(r.done / r.assigned) * 100}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-sm text-muted tabular-nums">
                    {t("colDone")} {r.done}/{r.assigned}
                  </span>
                </div>
                {r.pending.length === 0 ? (
                  <p className="text-sm text-green">{t("allDone")}</p>
                ) : (
                  <p className="text-sm text-muted">
                    {t("colPending")}:{" "}
                    {r.pending
                      .map(nameOf)
                      .sort((a, b) => a.localeCompare(b))
                      .join(", ")}
                  </p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
