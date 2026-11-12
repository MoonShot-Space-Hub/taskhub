import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { RoutineForm, StopRoutineButton } from "@/components/planner/routine-form";
import { canSetTeamRoutine } from "@/lib/permissions";
import type { Frequency } from "@/lib/routine";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { loadRoutineItems, type RoutineItem } from "@/server/routine-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("routine"))("title") };
}

/** My routine, my teams' routine, and (for HODs) routine I set for my team. */
export default async function RoutinePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("routine");
  const [items, { teams, people }] = await Promise.all([loadRoutineItems(), loadDirectory()]);
  const teamName = (id: string | null) => teams.find((x) => x.id === id)?.name ?? "";
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? "";

  const settableTeams = teams
    .filter((x) => !x.isHidden && canSetTeamRoutine(me, x.id))
    .map((x) => ({ id: x.id, name: x.name }));
  const canStop = (i: RoutineItem) =>
    i.createdBy === me.id ||
    i.employeeId === me.id ||
    (i.teamId !== null && canSetTeamRoutine(me, i.teamId));

  const mine = items.filter(
    (i) => i.employeeId === me.id || (i.teamId !== null && me.teamIds.includes(i.teamId)),
  );
  const forOthers = items.filter(
    (i) =>
      !mine.includes(i) && (i.createdBy === me.id || (i.teamId && canSetTeamRoutine(me, i.teamId))),
  );

  const describe = (i: RoutineItem) =>
    i.frequency === "weekly"
      ? t("everyWeekday", { day: t(`weekdays.${i.dueWeekday ?? 1}`) })
      : i.frequency === "monthly"
        ? t("everyMonthDay", { day: i.dueDay ?? 1 })
        : t("frequency.daily");

  const renderList = (list: RoutineItem[], showWho: boolean) =>
    list.length === 0 ? (
      <p className="px-4 py-4 text-muted">{t("noneYet")}</p>
    ) : (
      <ul className="divide-y divide-line">
        {(["daily", "weekly", "monthly"] as Frequency[]).flatMap((f) =>
          list
            .filter((i) => i.frequency === f)
            .map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold break-words">{i.title}</span>
                  <span className="block text-sm text-muted">
                    {describe(i)}
                    {showWho && " · "}
                    {showWho &&
                      (i.teamId
                        ? t("wholeTeamName", { team: teamName(i.teamId) })
                        : personName(i.employeeId))}
                    {!showWho && i.teamId && ` · ${t("fromTeam", { team: teamName(i.teamId) })}`}
                  </span>
                </span>
                {canStop(i) && <StopRoutineButton itemId={i.id} title={i.title} />}
              </li>
            )),
        )}
      </ul>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header className="flex items-center gap-2">
        <Link
          href="/notes"
          className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("back")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div>
          <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
          <p className="text-muted">{t("intro")}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">
          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            <h2 className="border-b border-line px-4 py-2.5 font-semibold">{t("mine")}</h2>
            {renderList(mine, false)}
          </section>
          {forOthers.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-line bg-surface">
              <h2 className="border-b border-line px-4 py-2.5 font-semibold">{t("setByMe")}</h2>
              {renderList(forOthers, true)}
            </section>
          )}
        </div>
        <RoutineForm teams={settableTeams} />
      </div>
    </div>
  );
}
