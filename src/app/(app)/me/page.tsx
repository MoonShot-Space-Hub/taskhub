import {
  BarChart3,
  Bot,
  CalendarDays,
  ChartNoAxesColumn,
  GraduationCap,
  ChevronRight,
  HelpCircle,
  KanbanSquare,
  KeyRound,
  LogOut,
  Shield,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { signOut } from "@/app/actions/auth";
import { PhoneAlerts } from "@/components/notifications/phone-alerts";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { canManageAutomation } from "@/lib/automations";
import {
  canManagePeople,
  canSeeToolsList,
  effectiveLevel,
  hasCompanyView,
} from "@/lib/permissions";
import { vapidPublicKey } from "@/lib/push";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { THEME_COOKIE, isTheme } from "@/lib/theme";
import { aiConfigured } from "@/server/ai";
import { loadMyAiAccess } from "@/server/ai-access";
import { loadDirectory } from "@/server/directory";
import { loadToolsTeamId } from "@/server/tool-queries";
import { loadMyTrackers } from "@/server/trackers";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("title") };
}

export default async function MePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tl = await getTranslations("levels");
  const supabase = await createSessionClient();
  const [{ teams, people }, myTrackers, toolsTeamId, approver, aiAccess] = await Promise.all([
    loadDirectory(),
    loadMyTrackers(me.id),
    loadToolsTeamId(),
    supabase.rpc("approver_for", { p_employee: me.id }),
    loadMyAiAccess(me),
  ]);
  const approverId = approver.data as string | null;
  const approverPerson = people.find((p) => p.id === approverId);
  const savedTheme = (await cookies()).get(THEME_COOKIE)?.value;
  // Side menu: leave out Trackers / Automations for someone who genuinely has nothing
  // to do there, and Tools & Credentials for a plain Employee (owner, 2026-11-24).
  // Employee and HOD also lose Analytics, and Assistant / AI reports unless they were
  // personally granted that (owner, 2026-11-25). The Manager's Me screen is trimmed
  // further still, to just Guide, People, Work calendar, Trainings and Change
  // password — no Trackers, Analytics, Tools, Automations, Assistant or AI reports
  // (owner, 2026-11-26 audit follow-up: "I want only pages home, messages, training,
  // sop and me and guide"). The HOD also loses Tools & Credentials and Automations
  // now (owner, same follow-up: "remove... tool cred from me and automation also") —
  // an AI Automation team member who happens to be a plain Employee keeper keeps it,
  // since that is their actual job (canSeeToolsList is unchanged for them).
  const isManager = me.accessLevel === "MANAGER";
  const isHod = effectiveLevel(me) === "LEAD";
  const showTrackers = myTrackers.length > 0 && !isManager;
  // Automations is Admin/Super Admin only now (see canManageAutomation) — this no
  // longer needs its own leadTeamIds check for an HOD.
  const showAutomations = canManageAutomation(me, null);
  const showTools = canSeeToolsList(me, toolsTeamId) && !isManager && !isHod;
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  const showAnalytics = !isEmployeeOrHod && !isManager;
  // Assistant only ever shows when the AI API is actually configured — it was
  // showing up in the menu with no working API behind it (owner, 2026-11-26: "drop
  // ask assitant from everywhere there is no ai api so fix this").
  const showAssistant = aiConfigured() && (!isEmployeeOrHod || aiAccess.ai) && !isManager;
  const showAiReports = (!isEmployeeOrHod || aiAccess.reports) && !isManager;

  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? "";
  const extraTeams = me.teamIds.filter((id) => id !== me.mainTeamId).map(teamName);

  const rows: [string, string][] = [
    [t("accessLevel"), tl(effectiveLevel(me))],
    [t("mainTeam"), teamName(me.mainTeamId)],
    ...(extraTeams.length > 0
      ? [[t("extraTeams"), extraTeams.join(", ")] as [string, string]]
      : []),
    [t("approver"), approverPerson?.name ?? t("noApprover")],
  ];

  // Fuller profile by role (owner, 2026-11-24): company-wide numbers for anyone with the
  // company view, and a HOD's own team(s) with headcount — all from data the app already
  // loaded, no new permission rules.
  const activePeople = people.filter((p) => p.active && !p.isHidden);
  const visibleTeams = teams.filter((x) => !x.isHidden);
  const hodCount = activePeople.filter((p) => p.leadTeamIds.length > 0).length;
  const showCompanyNumbers = hasCompanyView(me);
  const myLeadTeams = visibleTeams.filter((x) => me.leadTeamIds.includes(x.id));
  const teamHeadcount = (teamId: string) =>
    activePeople.filter((p) => p.mainTeamId === teamId || p.extraTeamIds.includes(teamId)).length;

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold lg:text-3xl">{t("title")}</h1>

      {/* One column on phones, two side by side on computers. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <Card>
            <p className="text-xl font-semibold">{me.name}</p>
            <p className="break-all text-muted">{me.email}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {showCompanyNumbers && (
            <Card>
              <p className="font-semibold">{t("companyTitle")}</p>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
                <div>
                  <dd className="text-2xl font-bold tabular-nums">{activePeople.length}</dd>
                  <dt className="text-sm text-muted">{t("peopleCount")}</dt>
                </div>
                <div>
                  <dd className="text-2xl font-bold tabular-nums">{visibleTeams.length}</dd>
                  <dt className="text-sm text-muted">{t("teamsCount")}</dt>
                </div>
                <div>
                  <dd className="text-2xl font-bold tabular-nums">{hodCount}</dd>
                  <dt className="text-sm text-muted">{t("hodsCount")}</dt>
                </div>
              </dl>
            </Card>
          )}

          {myLeadTeams.length > 0 && (
            <Card>
              <p className="font-semibold">{t("yourTeams")}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {myLeadTeams.map((team) => (
                  <li key={team.id} className="flex items-center justify-between gap-2">
                    <span>{team.name}</span>
                    <span className="text-sm text-muted">
                      {t("teamPeopleCount", { count: teamHeadcount(team.id) })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <nav className="flex flex-col gap-3">
            <MenuLink
              href="/guide"
              icon={<HelpCircle />}
              title={t("guide")}
              hint={t("guideHint")}
            />
            <MenuLink
              href="/me/people"
              icon={<Users />}
              title={t("people")}
              hint={t("peopleHint")}
            />
            <MenuLink
              href="/me/calendar"
              icon={<CalendarDays />}
              title={t("workCalendar")}
              hint={t("workCalendarHint")}
            />
            {showAssistant && (
              <MenuLink
                href="/assistant"
                icon={<Bot />}
                title={t("assistant")}
                hint={t("assistantHint")}
              />
            )}
            {showAiReports && (
              <MenuLink
                href="/reports"
                icon={<ChartNoAxesColumn />}
                title={t("aiReports")}
                hint={t("aiReportsHint")}
              />
            )}
            <MenuLink
              href="/trainings"
              icon={<GraduationCap />}
              title={t("trainings")}
              hint={t("trainingsHint")}
            />
            {showTrackers && (
              <MenuLink
                href="/trackers"
                icon={<KanbanSquare />}
                title={t("trackers")}
                hint={t("trackersHint")}
              />
            )}
            {showAnalytics && (
              <MenuLink
                href="/analytics"
                icon={<BarChart3 />}
                title={t("analytics")}
                hint={t("analyticsHint")}
              />
            )}
            {showTools && (
              <MenuLink href="/tools" icon={<Wrench />} title={t("tools")} hint={t("toolsHint")} />
            )}
            {showAutomations && (
              <MenuLink
                href="/automations"
                icon={<Zap />}
                title={t("automations")}
                hint={t("automationsHint")}
              />
            )}
            <MenuLink
              href="/change-password"
              icon={<KeyRound />}
              title={t("changePassword")}
              hint={t("changePasswordHint")}
            />
            {canManagePeople(me) && (
              <MenuLink href="/admin" icon={<Shield />} title={t("admin")} hint={t("adminHint")} />
            )}
          </nav>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-6">
            <ThemePicker current={isTheme(savedTheme) ? savedTheme : "light"} />
          </Card>

          <PhoneAlerts publicKey={vapidPublicKey()} />

          <form action={signOut}>
            <Button type="submit" variant="secondary" size="lg" block>
              <LogOut />
              {t("signOut")}
            </Button>
          </form>
        </div>
      </div>
    </>
  );
}

function MenuLink({
  href,
  icon,
  title,
  hint,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 hover:bg-sunken [&>svg]:size-6"
    >
      {icon}
      <span className="flex flex-1 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{hint}</span>
      </span>
      <ChevronRight className="text-muted" aria-hidden />
    </Link>
  );
}
