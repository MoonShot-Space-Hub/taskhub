import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SopsView } from "@/components/sops/sops-view";
import { getCurrentEmployee } from "@/lib/session";
import { sopTeamsFor } from "@/lib/sops";
import { loadDirectory } from "@/server/directory";
import { loadSops } from "@/server/sops";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("sops"))("title") };
}

/** SOP library: company-wide SOPs + each department's SOPs. */
export default async function SopsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("sops");
  const tc = await getTranslations("common");
  const [sops, { teams, people }] = await Promise.all([loadSops(), loadDirectory()]);
  const visibleTeams = teams.filter((x) => !x.isHidden).map((x) => ({ id: x.id, name: x.name }));
  const editable = sopTeamsFor(
    me,
    visibleTeams.map((x) => x.id),
  );
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <Link href="/me" className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted">
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{t("intro")}</p>
      <SopsView sops={sops} teams={visibleTeams} editableTeamIds={editable} names={names} />
    </>
  );
}
