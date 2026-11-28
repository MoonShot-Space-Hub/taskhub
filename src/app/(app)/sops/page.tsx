import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SopsView } from "@/components/sops/sops-view";
import { getCurrentEmployee } from "@/lib/session";
import { sopTeamsFor } from "@/lib/sops";
import { loadDirectory } from "@/server/directory";
import { canPurge } from "@/server/purge";
import { loadSops } from "@/server/sops";
import { loadToolsTeamId } from "@/server/tool-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("sops"))("title") };
}

/** SOP library: company-wide SOPs + each department's SOPs. */
export default async function SopsPage({ searchParams }: PageProps<"/sops">) {
  const { q } = await searchParams;
  const me = await getCurrentEmployee();
  const t = await getTranslations("sops");
  const [sops, { teams, people }, aiTeamId] = await Promise.all([
    loadSops(),
    loadDirectory(),
    loadToolsTeamId(),
  ]);
  const visibleTeams = teams.filter((x) => !x.isHidden).map((x) => ({ id: x.id, name: x.name }));
  const editable = sopTeamsFor(
    me,
    visibleTeams.map((x) => x.id),
    aiTeamId,
  );
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return (
    <>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="mb-4 text-muted">{t("intro")}</p>
      <SopsView
        initialQuery={typeof q === "string" ? q.slice(0, 80) : ""}
        sops={sops}
        teams={visibleTeams}
        editableTeamIds={editable}
        canPurge={canPurge(me, "sop", aiTeamId)}
        names={names}
      />
    </>
  );
}
