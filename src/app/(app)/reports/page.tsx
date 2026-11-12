import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { AiAccessRequest } from "@/components/ai/ai-access-request";
import { AiLabel } from "@/components/ai-label";
import { DocBody } from "@/components/docs/doc-body";
import { ReportForm } from "@/components/reports/report-form";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { aiConfigured } from "@/server/ai";
import { loadMyAiAccess } from "@/server/ai-access";
import { loadMyAiReports, reportChoices } from "@/server/ai-reports";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("reports"))("title") };
}

/**
 * AI reports (Version 2.6): the AI writes a report on my work, a team I lead, or the
 * company (if I see it all). Super Admin and Admins can use it; others ask the Super Admin.
 */
export default async function ReportsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("reports");
  const ta = await getTranslations("ai");
  const format = await getFormatter();
  const [access, { teams }] = await Promise.all([loadMyAiAccess(me), loadDirectory()]);
  const allowed = aiConfigured() && access.reports;
  const choices = allowed ? reportChoices(me, teams) : null;
  // Earlier reports stay readable even if access is later taken back.
  const reports = await loadMyAiReports(me);
  const teamName = (id: string | null) => teams.find((x) => x.id === id)?.name ?? "";
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T00:00:00+05:30`), { day: "numeric", month: "short" });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("intro")}</p>
      </header>

      {!aiConfigured() ? (
        <Card>
          <h2 className="font-semibold">{ta("notSetUpTitle")}</h2>
          <p className="text-muted">{ta("notSetUpBody")}</p>
        </Card>
      ) : !access.reports ? (
        <AiAccessRequest
          kind="reports"
          pending={access.pending.includes("reports")}
          canAsk={access.canAsk}
        />
      ) : (
        <ReportForm
          scopes={choices!.scopes}
          teams={choices!.teamIds.map((id) => ({ id, name: teamName(id) }))}
        />
      )}

      {reports.length > 0 && (
        <section aria-labelledby="my-reports" className="flex flex-col gap-2">
          <h2 id="my-reports" className="px-1 text-sm font-bold tracking-wide text-muted uppercase">
            {t("mine")}
          </h2>
          {reports.map((r, i) => (
            <details
              key={r.id}
              open={i === 0}
              className="group rounded-2xl border border-line bg-surface shadow-xs"
            >
              <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-2 rounded-2xl px-4 py-3 focus-visible:ring-2 focus-visible:ring-ink focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 font-semibold">
                  {r.scope === "team"
                    ? teamName(r.teamId)
                    : t(`scope.${r.scope === "person" ? "me" : "company"}`)}
                  <span className="font-normal text-muted">
                    {" · "}
                    {day(r.periodStart)} – {day(r.periodEnd)}
                  </span>
                </span>
                <AiLabel />
              </summary>
              <div className="border-t border-line px-4 pt-3 pb-4">
                <DocBody body={r.body} />
                <p className="mt-3 text-sm text-muted">
                  {t("madeOn", {
                    date: format.dateTime(new Date(r.createdAt), {
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "Asia/Kolkata",
                    }),
                  })}
                </p>
              </div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
