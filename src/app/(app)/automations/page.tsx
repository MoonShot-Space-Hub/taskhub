import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AutomationsView } from "@/components/automations/automations-view";
import { canManageAutomation } from "@/lib/automations";
import { getCurrentEmployee } from "@/lib/session";
import { TASK_STATUSES } from "@/lib/tasks/model";
import { loadAutomations } from "@/server/automations";
import { loadDirectory } from "@/server/directory";
import { loadMyTrackers } from "@/server/trackers";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("automations"))("title") };
}

/** Automations: simple "when … then tell …" rules (Version 2.0). */
export default async function AutomationsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("automations");
  const ts = await getTranslations("status");
  const [rules, { teams, people }, trackers] = await Promise.all([
    loadAutomations(),
    loadDirectory(),
    loadMyTrackers(me.id),
  ]);
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const teamChoices = [
    ...(canManageAutomation(me, null) ? [{ id: "", name: t("everyTeam") }] : []),
    ...visibleTeams
      .filter((x) => canManageAutomation(me, x.id))
      .map((x) => ({ id: x.id, name: x.name })),
  ];
  const trackerChoices = trackers
    .filter((x) => canManageAutomation(me, x.teamId))
    .map((x) => ({
      id: x.id,
      name: x.name,
      stages: x.stages.map((s) => ({ key: s.key, label: s.label })),
    }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <p className="-mt-2 text-muted">{t("intro")}</p>
      <AutomationsView
        rules={rules}
        teams={visibleTeams.map((x) => ({ id: x.id, name: x.name }))}
        teamChoices={teamChoices}
        trackers={trackers.map((x) => ({
          id: x.id,
          name: x.name,
          stages: x.stages.map((s) => ({ key: s.key, label: s.label })),
        }))}
        trackerChoices={trackerChoices}
        statuses={TASK_STATUSES.map((s) => ({ key: s, label: ts(s) }))}
        people={people
          .filter((p) => p.active && !p.isHidden)
          .map((p) => ({ id: p.id, name: p.name }))
          .sort((a, b) => a.name.localeCompare(b.name))}
        manageable={Object.fromEntries(
          [null, ...visibleTeams.map((x) => x.id)].map((id) => [
            id ?? "",
            canManageAutomation(me, id),
          ]),
        )}
      />
    </div>
  );
}
