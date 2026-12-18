import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SwitchAccount } from "@/components/admin/switch-account";
import { ToolAccessByPerson } from "@/components/admin/tool-access-by-person";
import { AccessRequests } from "@/components/tools/access-requests";
import { Card } from "@/components/ui/card";
import { getCurrentEmployee } from "@/lib/session";
import { loadAdminAccessOverview } from "@/server/admin-access";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("adminAccess"))("title") };
}

/**
 * Super Admin: everyone's access level and tool access in one place (owner,
 * 2026-11-24). Additive — Admin → People and Tools are unchanged. AI access is gone
 * from here too — there's no AI feature left to grant access to (owner, 2026-11-26).
 */
export default async function AdminAccessPage() {
  const me = await getCurrentEmployee();
  const overview = await loadAdminAccessOverview(me);
  if (!overview) notFound();
  const t = await getTranslations("adminAccess");
  const tc = await getTranslations("common");
  const tl = await getTranslations("levels");

  return (
    <>
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="adminAccess" title={t("title")} subtitle={t("intro")} className="mb-6" />

      <div className="flex flex-col gap-8">
        <section aria-labelledby="switch-view" className="flex flex-col gap-2">
          <h2 id="switch-view" className="text-lg font-semibold">
            {t("switchTitle")}
          </h2>
          <p className="text-sm text-muted">{t("switchHint")}</p>
          <SwitchAccount candidates={overview.switchCandidates} />
        </section>

        <section aria-labelledby="access-levels" className="flex flex-col gap-2">
          <h2 id="access-levels" className="text-lg font-semibold">
            {t("levelsTitle")}
          </h2>
          <p className="text-sm text-muted">{t("levelsHint")}</p>
          <div className="overflow-hidden rounded-2xl border border-line">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-sunken text-left">
                  <th scope="col" className="px-4 py-2 font-semibold">
                    {t("colName")}
                  </th>
                  <th scope="col" className="px-4 py-2 font-semibold">
                    {t("colTeam")}
                  </th>
                  <th scope="col" className="px-4 py-2 font-semibold">
                    {t("colLevel")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {overview.people.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2 font-medium">{p.name}</td>
                    <td className="px-4 py-2 text-muted">{p.team}</td>
                    <td className="px-4 py-2">{tl(p.accessLevel)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Link
            href="/admin/people"
            className="self-start text-sm font-semibold text-ink underline"
          >
            {t("changeLevel")}
          </Link>
        </section>

        <section aria-labelledby="tool-requests" className="flex flex-col gap-2">
          <h2 id="tool-requests" className="text-lg font-semibold">
            {t("toolRequestsTitle")} (
            {overview.toolRequests.length + overview.toolSuggestions.length})
          </h2>
          {overview.toolRequests.length === 0 && overview.toolSuggestions.length === 0 ? (
            <Card className="text-muted">{t("noToolRequests")}</Card>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line">
              <AccessRequests
                requests={overview.toolRequests}
                suggestions={overview.toolSuggestions}
              />
            </div>
          )}
        </section>

        <section aria-labelledby="tool-access" className="flex flex-col gap-2">
          <h2 id="tool-access" className="text-lg font-semibold">
            {t("toolAccessTitle")}
          </h2>
          <ToolAccessByPerson rows={overview.toolAccessByPerson} empty={t("noToolAccess")} />
          <Link href="/tools" className="self-start text-sm font-semibold text-ink underline">
            {t("seeTools")}
          </Link>
        </section>
      </div>
    </>
  );
}
