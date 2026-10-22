import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AccessRequests } from "@/components/tools/access-requests";
import { ArchiveSection } from "@/components/tools/archive-section";
import { rupees } from "@/components/tools/price";
import { ToolsView, type ToolRow } from "@/components/tools/tools-view";
import { nowMs } from "@/lib/dates";
import { hasCompanyView, isToolsKeeper } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { isLive, loadArchivedTools, loadTools, monthlyCost } from "@/server/tool-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tools"))("title") };
}

/**
 * Tools & Credentials: every tool the company uses, with all its accounts. Run by the
 * AI Automation team. Everyone sees the list; logins only for keepers or after approval.
 */
export default async function ToolsPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("tools");
  const format = await getFormatter();
  const [{ tools, access, reveals90d, toolsTeamId }, { teams, people }, archived] =
    await Promise.all([loadTools(), loadDirectory(), loadArchivedTools()]);
  const keeper = isToolsKeeper(me, toolsTeamId);
  const seePrices = keeper || hasCompanyView(me);
  const nameOf = (id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? "—") : "—");
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "—";
  const now = nowMs();

  const active = tools.filter((x) => x.status === "active");
  const rows: ToolRow[] = active.map((tool) => {
    const mine = access.filter((a) => a.toolId === tool.id && a.employeeId === me.id);
    const live = mine.find((a) => isLive(a, now)) ?? null;
    return {
      tool,
      teamNames: [...new Set([...tool.teamIds, ...tool.accounts.flatMap((a) => a.teamIds)])].map(
        teamName,
      ),
      peopleNames: [...new Set(tool.accounts.flatMap((a) => a.peopleIds))].map((id) => nameOf(id)),
      keeper,
      seePrices,
      myAccess: live ?? mine[0] ?? null,
      myAccessLive: Boolean(live),
      peopleWithAccess: keeper
        ? access
            .filter((a) => a.toolId === tool.id && isLive(a, now))
            .map((a) => ({ accessId: a.id, name: nameOf(a.employeeId) }))
        : null,
      shown90d: keeper ? (reveals90d[tool.id] ?? 0) : null,
    };
  });

  // Waiting for an answer (keepers): login requests and tool suggestions.
  const requests = keeper
    ? access
        .filter((a) => a.status === "pending" && a.employeeId !== me.id)
        .flatMap((a) => {
          const tool = tools.find((x) => x.id === a.toolId);
          return tool
            ? [
                {
                  id: a.id,
                  person: nameOf(a.employeeId),
                  tool: tool.name,
                  reason: a.reason,
                  requestedAt: a.requestedAt,
                },
              ]
            : [];
        })
    : [];
  const suggestions = keeper
    ? tools
        .filter((x) => x.status === "suggested")
        .map((x) => ({
          id: x.id,
          person: nameOf(x.createdBy),
          tool: x.name,
          team: teamName(x.teamId),
          reason: x.reason,
        }))
    : [];
  const mySuggestions = tools.filter((x) => x.createdBy === me.id && x.status !== "active");

  const visibleTeams = teams
    .filter((x) => !x.isHidden)
    .map((x) => ({ id: x.id, name: x.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Spending (keepers and company leaders): every active account.
  // Each account belongs to the departments tagged on it (else its tool's main one).
  // Only Active accounts cost money; an account shared by 2 departments is split in 2.
  const accounts = active.flatMap((tool) =>
    tool.accounts.map((a) => ({
      tool,
      a,
      teams: a.teamIds.length ? a.teamIds : [tool.teamId],
      monthly: a.subscription === "active" ? monthlyCost(a) : 0,
    })),
  );
  const totalMonthly = accounts.reduce((n, x) => n + x.monthly, 0);
  const byTeam = [...new Set(accounts.flatMap((x) => x.teams))]
    .map((teamId) => {
      const list = accounts.filter((x) => x.teams.includes(teamId));
      return {
        teamId,
        name: teamName(teamId),
        tools: new Set(list.map((x) => x.tool.id)).size,
        accounts: list.length,
        monthly: list.reduce((n, x) => n + x.monthly / x.teams.length, 0),
      };
    })
    .sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));
  const accountTotal = accounts.length;
  const today = new Date(now).toISOString().slice(0, 10);
  const in30 = new Date(now + 30 * 86_400_000).toISOString().slice(0, 10);
  const renewals = accounts
    .filter(
      (x) =>
        x.a.subscription === "active" &&
        x.a.renewalDate &&
        x.a.renewalDate >= today &&
        x.a.renewalDate <= in30,
    )
    .sort((a, b) => a.a.renewalDate!.localeCompare(b.a.renewalDate!));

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
          <p className="text-muted">{keeper ? t("introKeeper") : t("intro")}</p>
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

      <ToolsView
        rows={rows}
        keeper={keeper}
        teams={visibleTeams}
        people={people
          .filter((p) => p.active && !p.isHidden)
          .map((p) => ({ id: p.id, name: p.name, team: teamName(p.mainTeamId) }))
          .sort((a, b) => a.name.localeCompare(b.name))}
        defaultTeamId={toolsTeamId ?? me.mainTeamId}
      />

      {keeper && <ArchiveSection items={archived} canPurge={me.accessLevel === "SUPER_ADMIN"} />}

      {seePrices && totalMonthly > 0 && (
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
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th scope="col" className="py-2 pr-2 font-semibold">
                    {t("department")}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">
                    {t("colTools")}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold">
                    {t("colAccounts")}
                  </th>
                  <th scope="col" className="py-2 pl-2 text-right font-semibold">
                    {t("colPerMonth")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {byTeam.map((r) => (
                  <tr key={r.teamId}>
                    <th scope="row" className="py-2 pr-2 text-left font-medium">
                      {r.name}
                    </th>
                    <td className="px-2 py-2 text-right tabular-nums">{r.tools}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.accounts}</td>
                    <td className="py-2 pl-2 text-right font-semibold whitespace-nowrap tabular-nums">
                      {rupees(r.monthly)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line font-bold">
                  <th scope="row" className="py-2 pr-2 text-left">
                    {t("total")}
                  </th>
                  <td className="px-2 py-2 text-right tabular-nums">{active.length}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{accountTotal}</td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap tabular-nums">
                    {rupees(totalMonthly)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-muted">{t("spendingNote")}</p>
          {renewals.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">{t("renewalsSoon")}</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {renewals.map((x) => (
                  <li key={x.a.id}>
                    {format.dateTime(new Date(`${x.a.renewalDate}T00:00:00+05:30`), {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · <span className="font-semibold">{x.tool.name}</span> · {x.a.label}
                    {x.a.priceAmount ? ` · ${rupees(x.a.priceAmount)}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
