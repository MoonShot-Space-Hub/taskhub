import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { UpdatesView } from "@/components/updates/updates-view";
import { getCurrentEmployee } from "@/lib/session";
import { canAddUpdates, readUpdateTab, seesNews } from "@/lib/updates";
import { loadDirectory } from "@/server/directory";
import { loadResearchNews } from "@/server/research-news";
import { loadFeed } from "@/server/update-feeds";
import { loadUpdateItems } from "@/server/updates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("news"))("title") };
}

/**
 * Knowledge → Updates: economic calendar, videos, data, marketing stats and online
 * trends; headlines last, and not for Sales or Trading (owner, 2026-12-30).
 */
export default async function UpdatesPage({ searchParams }: PageProps<"/news">) {
  const me = await getCurrentEmployee();
  const [{ tab }, news, items, trends, indicators, { teams, people }] = await Promise.all([
    searchParams,
    loadResearchNews(),
    loadUpdateItems(),
    loadFeed("trends"),
    loadFeed("indicators"),
    loadDirectory(),
  ]);
  const superAdmin = me.accessLevel === "SUPER_ADMIN";
  const mine = new Set([me.mainTeamId, ...me.teamIds, ...me.leadTeamIds]);
  const mySlugs = teams.filter((t) => mine.has(t.id)).map((t) => t.slug);
  const adders = new Set(items.map((i) => i.createdBy));
  return (
    <UpdatesView
      initialTab={readUpdateTab(tab)}
      news={seesNews(superAdmin, mySlugs) ? news : []}
      items={items}
      trends={trends}
      indicators={indicators}
      teams={teams.filter((t) => !t.isHidden).map((t) => ({ id: t.id, name: t.name }))}
      adderNames={Object.fromEntries(
        people.filter((p) => adders.has(p.id)).map((p) => [p.id, p.name]),
      )}
      meId={me.id}
      canAdd={canAddUpdates(me)}
      superAdmin={superAdmin}
    />
  );
}
