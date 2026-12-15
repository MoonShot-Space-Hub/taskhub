import {
  BarChart3,
  Bot,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronRight,
  ClipboardList,
  HelpCircle,
  KanbanSquare,
  KeyRound,
  LogOut,
  Newspaper,
  Shield,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import { ProfilePhotoEditor } from "@/components/me/profile-photo-editor";
import { PageHeader } from "@/components/ui/page-header";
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
import { canManageStatsTemplate } from "@/lib/stats";
import { getCurrentEmployee } from "@/lib/session";
import { createSessionClient } from "@/lib/supabase/server";
import { THEME_COOKIE, isTheme } from "@/lib/theme";
import { loadDirectory } from "@/server/directory";
import { loadToolsTeamId } from "@/server/tool-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("title") };
}

export default async function MePage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("me");
  const tl = await getTranslations("levels");
  const tph = await getTranslations("pageHeader");
  const supabase = await createSessionClient();
  const [{ teams, people }, toolsTeamId, approver] = await Promise.all([
    loadDirectory(),
    loadToolsTeamId(),
    supabase.rpc("approver_for", { p_employee: me.id }),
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
  const isSuperAdmin = me.accessLevel === "SUPER_ADMIN";
  // Trackers, Automations and AI reports are gone everywhere now, Founder and Super
  // Admin included (owner, 2026-11-26 audit): see the matching note in layout.tsx.
  const showTrackers = false;
  const showAutomations = canManageAutomation(me, null);
  // HOD, Admins and Super Admin only — the Manager's own Me screen stays trimmed to
  // its small fixed list (same reasoning as showTools/showAnalytics above).
  const showStatsTemplate = canManageStatsTemplate(me, null) && !isManager;
  // Super Admin's People directory and Tools & Credentials move into the Admin
  // portal instead — that account is a pure admin portal now, with one place
  // for everything rather than scattered Me-screen links (owner, 2026-11-26:
  // "don't make it like people discovery different and the admin section
  // different... why there is tools and credentials separate?").
  const showTools = canSeeToolsList(me, toolsTeamId) && !isManager && !isHod && !isSuperAdmin;
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  const showAnalytics = !isEmployeeOrHod && !isManager;
  // Assistant is off everywhere for now — hiding it behind aiConfigured() wasn't
  // enough (owner, 2026-11-26, twice: "drop ask assitant from everywhere there is
  // no ai api so fix this", then "you didnt remove ask assistant from everywhere").
  // Unconditional until there's a real AI API to turn this back on.
  const showAssistant = false;
  const showAiReports = false;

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
      <PageHeader page="me" title={t("title")} subtitle={tph("me")} className="mb-4" />

      {/* One column on phones, two side by side on computers. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-4">
          <Card>
            <ProfilePhotoEditor
              meId={me.id}
              hasPhoto={Boolean(people.find((p) => p.id === me.id)?.photoUrl)}
              disabled={Boolean(me.actingSuperAdmin)}
            />
            <p className="mt-3 text-xl font-semibold">{me.name}</p>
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
            {!isSuperAdmin && (
              <MenuLink
                href="/me/people"
                icon={<Users />}
                title={t("people")}
                hint={t("peopleHint")}
              />
            )}
            <MenuLink
              href="/me/calendar"
              icon={<CalendarDays />}
              title={t("workCalendar")}
              hint={t("workCalendarHint")}
            />
            <MenuLink href="/news" icon={<Newspaper />} title={t("news")} hint={t("newsHint")} />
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
            {showTrackers && (
              <MenuLink
                href="/trackers"
                icon={<KanbanSquare />}
                title={t("trackers")}
                hint={t("trackersHint")}
              />
            )}
            {showStatsTemplate && (
              <MenuLink
                href="/stats/template"
                icon={<ClipboardList />}
                title={t("statsTemplate")}
                hint={t("statsTemplateHint")}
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
            {!me.actingSuperAdmin && (
              <MenuLink
                href="/change-password"
                icon={<KeyRound />}
                title={t("changePassword")}
                hint={t("changePasswordHint")}
              />
            )}
            {canManagePeople(me) && (
              <MenuLink href="/admin" icon={<Shield />} title={t("admin")} hint={t("adminHint")} />
            )}
          </nav>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4">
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
      className="glass flex min-h-16 items-center gap-4 rounded-2xl border border-line px-4 py-3 hover:bg-sunken [&>svg]:size-6"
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
