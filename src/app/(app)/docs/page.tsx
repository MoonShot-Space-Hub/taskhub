import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DocsList } from "@/components/docs/docs-list";
import { canEditDoc } from "@/lib/docs";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadDocs } from "@/server/docs";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("docs"))("title") };
}

/** Docs: shared pages — company-wide and each team's (Version 1.6). */
export default async function DocsPage() {
  const me = await getCurrentEmployee();
  const [docs, { teams }] = await Promise.all([loadDocs(), loadDirectory()]);
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const places = visibleTeams
    .filter((x) => docs.some((d) => d.teamId === x.id) || canEditDoc(me, x.id))
    .map((x) => ({ id: x.id, name: x.name }));
  const canAdd = canEditDoc(me, null) || visibleTeams.some((x) => canEditDoc(me, x.id));
  return <DocsList docs={docs} places={places} canAdd={canAdd} />;
}
