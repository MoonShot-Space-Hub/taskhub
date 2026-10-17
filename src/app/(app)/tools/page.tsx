import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AccessRequests } from "@/components/tools/access-requests";
import { rupees } from "@/components/tools/price";
import { ToolsView, type ToolRow } from "@/components/tools/tools-view";
import {
  canDecideToolAccess,
  canManageTools,
  canRequestTool,
  canSeeLoginDirectly,
  hasCompanyView,
} from "@/lib/permissions";
import { nowMs } from "@/lib/dates";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { isLive, loadTools, monthlyCost } from "@/server/tool-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tools"))("title") };
}

/** Department tools: logins on request, requests to answer, and spending for leaders. */
export default async function ToolsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("tools");
  const format = await getFormatter();
  const [{ tools, access, reveals90d }, { teams, people }] = await Promise.all([
    loadTools(),
    loadDirectory(),
  ]);
  const nameOf = (id: string | null) =>
    id ? (people.find((p) => p.id === id)?.name ?? "—") : null;
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const now = nowMs();
  const leader = hasCompanyView(me);

  const active = tools.filter((x) => x.status === "active");
  const rows: ToolRow[] = active.map((tool) => {
    const mine = access.filter((a) => a.toolId === tool.id && a.employeeId === me.id);
    const live = mine.find((a) => isLive(a, now)) ?? null;
    const latest = live ?? mine[0] ?? null;
    const oversee =
      canManageTools(me, tool.teamId) || canSeeLoginDirectly(me, tool.teamId) || leader;
    return {
      tool,
      teamName: teamName(tool.teamId),
      ownerName: nameOf(tool.ownerId),
      canManage: canManageTools(me, tool.teamId),
      canSeeDirectly: canSeeLoginDirectly(me, tool.teamId),
      canRequest: canRequestTool(me, tool.teamId),
      myAccess: latest,
      myAccessLive: Boolean(live),
      peopleWithAccess: oversee
        ? [
            ...new Set(
              access
                .filter((a) => a.toolId === tool.id && isLive(a, now))
                .map((a) => nameOf(a.employeeId)!),
            ),
          ]
        : null,
      shown90d: oversee ? (reveals90d[tool.id] ?? 0) : null,
    };
  });

  // Waiting for me: access requests and suggestions for teams I answer for.
  const requests = access
    .filter((a) => a.status === "pending")
    .flatMap((a) => {
      const tool = tools.find((x) => x.id === a.toolId);
      if (!tool || a.employeeId === me.id || !canDecideToolAccess(me, tool.teamId)) return [];
      return [
        {
          id: a.id,
          person: nameOf(a.employeeId) ?? "—",
          tool: tool.name,
          team: teamName(tool.teamId),
          reason: a.reason,
          requestedAt: a.requestedAt,
        },
      ];
    });
  const suggestions = tools
    .filter((x) => x.status === "suggested" && canManageTools(me, x.teamId))
    .map((x) => ({
      id: x.id,
      person: nameOf(x.createdBy) ?? "—",
      tool: x.name,
      team: teamName(x.teamId),
      reason: x.reason,
    }));
  const mySuggestions = tools.filter((x) => x.createdBy === me.id && x.status !== "active");

  const visibleTeams = teams.filter((x) => !x.isHidden);
  const manageTeams = visibleTeams
    .filter((x) => canManageTools(me, x.id))
    .map((x) => ({ id: x.id, name: x.name }));
  const myTeams = visibleTeams
    .filter((x) => canRequestTool(me, x.id))
    .map((x) => ({ id: x.id, name: x.name }));
  const directory = people
    .filter((p) => p.active && !p.isHidden)
    .map((p) => ({ id: p.id, name: p.name, teamIds: [p.mainTeamId, ...p.extraTeamIds] }));

  // Spending (leaders: all teams; HODs: their teams).
  const spendTools = active.filter((x) => leader || me.leadTeamIds.includes(x.teamId));
  const byTeam = [...new Set(spendTools.map((x) => x.teamId))]
    .map((teamId) => {
      const list = spendTools.filter((x) => x.teamId === teamId);
      const monthly = list.reduce((n, x) => n + monthlyCost(x), 0);
      return { teamId, name: teamName(teamId), count: list.length, monthly };
    })
    .sort((a, b) => b.monthly - a.monthly);
  const totalMonthly = byTeam.reduce((n, r) => n + r.monthly, 0);
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(now + 30 * 86_400_000).toISOString().slice(0, 10);
  const renewals = spendTools
    .filter((x) => x.renewalDate && x.renewalDate >= today && x.renewalDate <= in30)
    .sort((a, b) => a.renewalDate!.localeCompare(b.renewalDate!));
  const mostUsed = spendTools
    .map((x) => ({
      tool: x,
      count: (reveals90d[x.id] ?? 0) + access.filter((a) => a.toolId === x.id).length,
    }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start gap-2">
        <Link
          href="/me"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("back")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div>
          <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
          <p className="text-muted">{t("intro")}</p>
        </div>
      </header>

      {(requests.length > 0 || suggestions.length > 0) && (
        <section className="overflow-hidden rounded-2xl border-2 border-haldi/60 bg-surface">
          <h2 className="border-b border-line px-4 py-2.5 font-semibold">
            {t("waitingForYou")} ({requests.length + suggestions.length})
          </h2>
          <AccessRequests requests={requests} suggestions={suggestions} />
        </section>
      )}

      {mySuggestions.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {mySuggestions.map((x) => (
            <li key={x.id} className="rounded-xl bg-sunken px-3 py-2">
              {t(x.status === "declined" ? "mySuggestionDeclined" : "mySuggestionWaiting", {
                tool: x.name,
              })}
            </li>
          ))}
        </ul>
      )}

      <ToolsView rows={rows} manageTeams={manageTeams} myTeams={myTeams} people={directory} />

      {byTeam.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-lg font-semibold">{t("spending")}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-sunken p-3">
              <p className="text-2xl font-bold tabular-nums">{rupees(totalMonthly)}</p>
              <p className="text-sm text-muted">{t("perMonthTotal")}</p>
            </div>
            <div className="rounded-xl bg-sunken p-3">
              <p className="text-2xl font-bold tabular-nums">{rupees(totalMonthly * 12)}</p>
              <p className="text-sm text-muted">{t("perYearTotal")}</p>
            </div>
          </div>
          <ul className="divide-y divide-line">
            {byTeam.map((r) => (
              <li key={r.teamId} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                <span className="text-sm text-muted">{t("toolCount", { count: r.count })}</span>
                <span className="w-28 text-right font-semibold tabular-nums">
                  {rupees(r.monthly)}
                </span>
                <span
                  className="hidden h-2 w-24 overflow-hidden rounded-full bg-sunken sm:block"
                  aria-hidden
                >
                  <span
                    className="block h-full bg-ink"
                    style={{ width: `${totalMonthly ? (r.monthly / totalMonthly) * 100 : 0}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
          {renewals.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">{t("renewalsSoon")}</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {renewals.map((x) => (
                  <li key={x.id}>
                    {format.dateTime(new Date(`${x.renewalDate}T00:00:00+05:30`), {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · <span className="font-semibold">{x.name}</span> · {teamName(x.teamId)}
                    {x.priceAmount ? ` · ${rupees(x.priceAmount)}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {mostUsed.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">{t("mostUsed")}</h3>
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
                {mostUsed.map((x) => (
                  <li key={x.tool.id}>
                    {x.tool.name} · {teamName(x.tool.teamId)} · {t("uses", { count: x.count })}
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-xs text-muted">{t("usesNote")}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
