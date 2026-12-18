import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { BottomNav, SideNav } from "@/components/bottom-nav";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { RoleSwitchBanner } from "@/components/layout/role-switch-banner";
import { AppInstallBeacon } from "@/components/live/app-install-beacon";
import { BackNav } from "@/components/layout/back-nav";
import { LiveRefresh } from "@/components/live/live-refresh";
import { PollRefresh } from "@/components/live/poll-refresh";
import { PullToRefresh } from "@/components/live/pull-to-refresh";
import { PresenceProvider } from "@/components/messages/presence-provider";
import { PeoplePhotosProvider } from "@/components/people-photos-provider";
import { SearchProvider } from "@/components/search/search-dialog";
import { SwitchAccountProvider } from "@/components/admin/switch-account-provider";
import { AlertsProvider } from "@/components/notifications/alerts-provider";
import { NotificationPrompt } from "@/components/notifications/notification-prompt";
import { TaskSheetProvider } from "@/components/tasks/task-sheet-provider";
import { WorkCalendarProvider } from "@/components/work-calendar-provider";
import { canManageAutomation } from "@/lib/automations";
import { canSwitchAccount, effectiveLevel } from "@/lib/permissions";
import { getCurrentEmployee } from "@/lib/session";
import { SERVER_ONLY_MESSAGES } from "@/lib/client-messages";
import { vapidPublicKey } from "@/lib/push";
import { SIDENAV_COOKIE, isSideNavCollapsed } from "@/lib/sidenav";
import { createSessionClient } from "@/lib/supabase/server";
import { aiConfigured } from "@/server/ai";
import { loadMyAiAccess } from "@/server/ai-access";
import { loadDirectory } from "@/server/directory";
import { loadUnreadCount } from "@/server/message-queries";
import { loadBellCount } from "@/server/notification-queries";
import { switchCandidatesFrom } from "@/server/impersonation";
import { loadWorkCalendar } from "@/server/work-calendar";

/**
 * Signed-in app. Phones: one column with five big bottom buttons.
 * Computers: grouped side menu on the left and a wide content area.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const me = await getCurrentEmployee(); // sends strangers to /sign-in or /not-allowed
  // People with a starting password must choose their own before using the app — but
  // never while a Super Admin is only switched to view/act as them (owner, 2026-11-25):
  // that screen has no "Back to Super Admin" banner, and submitting it would change the
  // real person's password, not the Super Admin's own.
  if (me.mustChangePassword && !me.actingSuperAdmin) redirect("/change-password");
  // Names for task rows and the task panel (only people this person may see).
  // Everything runs at the same time instead of one after another.
  const supabase = await createSessionClient();
  const [{ teams, people }, unread, bell, , calendar, aiAccess] = await Promise.all([
    loadDirectory(),
    loadUnreadCount(),
    loadBellCount(),
    supabase.rpc("touch_last_seen"),
    loadWorkCalendar(),
    loadMyAiAccess(me),
  ]);
  // Side menu: leave out Trackers / Automations for someone who genuinely has nothing
  // to do there (owner, 2026-11-24). Employee and HOD also lose Analytics, and
  // Assistant / AI reports unless they were personally granted that (owner, 2026-11-25).
  // The Manager's menu is trimmed further still, to just Home · Trainings · Messages ·
  // SOPs · Me · Guide — no Inbox, Calendar, Trackers, Analytics, Assistant, AI reports,
  // Docs, Tools, Automations, Tasks or Notes as standing menu entries (owner,
  // 2026-11-26 audit follow-up: "I want only pages home, messages, training, sop and
  // me and guide"; confirmed further: "remove task and notes also and ai assistant
  // also"). The /tasks and /notes pages themselves are unaffected — still reachable
  // through tiles and links on Home — this only removes their persistent buttons.
  // Employee and HOD also lose Docs now (owner, 2026-11-26, same audit follow-up:
  // "remove docs section... from me and automation also... same goes for employee").
  // Inbox is gone for the Employee, HOD and HR Admin too, on top of the Manager
  // (owner, 2026-11-26 follow-up: "remove indox, for all emloyes and hod"; "for hr
  // admin team same as employe").
  const isManager = me.accessLevel === "MANAGER";
  const isHrAdmin = me.accessLevel === "ADMIN";
  const isSuperAdmin = me.accessLevel === "SUPER_ADMIN";
  const isEmployeeOrHod = ["MEMBER", "LEAD"].includes(effectiveLevel(me));
  // Team Trackers, Automations and AI reports are gone everywhere now, Founder and
  // Super Admin included (owner, 2026-11-26 audit: "team tracker also I don't want.
  // So drop it from everywhere... even the automation I told you I don't want
  // anywhere... just remove the AI reporting and all every kind of stuff"). Nothing
  // underneath is deleted — the Trackers and Automations data and engine are
  // untouched, only these entry points go away.
  const showTrackers = false;
  const showAutomations = canManageAutomation(me, null);
  const showAnalytics = !isEmployeeOrHod && !isManager;
  // Assistant is off everywhere for now — hiding it behind aiConfigured() wasn't
  // enough (owner, 2026-11-26, twice: "drop ask assitant from everywhere there is
  // no ai api so fix this", then "you didnt remove ask assistant from everywhere").
  // Unconditional until there's a real AI API to turn this back on.
  const showAssistant = false;
  const showAiReports = false;
  // Super Admin loses Inbox and Docs too now — that account is a pure admin
  // portal, kept apart from Founder, who keeps both (owner, 2026-11-26: "Inbox,
  // remove from the super admin... Remove docs from the super admin").
  const showInbox = !isManager && !isEmployeeOrHod && !isHrAdmin && !isSuperAdmin;
  const showCalendar = !isManager;
  const showDocs = !isManager && !isEmployeeOrHod && !isHrAdmin && !isSuperAdmin;
  const showTasks = !isManager;
  const showNotes = !isManager;
  const switchCandidates = canSwitchAccount(me) ? switchCandidatesFrom(people, teams) : [];
  const names = {
    people: Object.fromEntries(people.map((p) => [p.id, p.name])),
    teams: Object.fromEntries(teams.map((t) => [t.id, t.name])),
  };
  const askTeams = teams
    .filter((t) => !t.isHidden && !me.teamIds.includes(t.id))
    .map((t) => ({ id: t.id, name: t.name }));
  const contacts = people
    .filter((p) => p.active && !p.isHidden && p.id !== me.id)
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // The root layout only sends public pages a small slice of messages (owner,
  // 2026-11-26) — the signed-in app needs the rest, so it provides them here. Words only
  // server pages read (the Guide alone is ~19 KB) stay on the server: this object is
  // serialized into every signed-in page and every background refresh, which is real
  // CPU on the Cloudflare Worker (2026-12-01).
  const photos = Object.fromEntries(
    people.filter((p) => p.photoUrl).map((p) => [p.id, p.photoUrl as string]),
  );
  const messages = Object.fromEntries(
    Object.entries(await getMessages()).filter(([ns]) => !SERVER_ONLY_MESSAGES.has(ns)),
  );

  return (
    <NextIntlClientProvider messages={messages}>
      <AlertsProvider meId={me.id} initialCount={bell} chatUnread={unread}>
        <PresenceProvider meId={me.id}>
          <PeoplePhotosProvider photos={photos}>
            <WorkCalendarProvider calendar={calendar}>
              <TaskSheetProvider
                names={names}
                meId={me.id}
                askTeams={askTeams}
                contacts={contacts}
                aiReady={aiConfigured() && aiAccess.ai}
                isManager={isManager}
              >
                <SearchProvider>
                  <SwitchAccountProvider
                    enabled={canSwitchAccount(me)}
                    candidates={switchCandidates}
                  >
                    <div className="app-shell flex min-h-dvh">
                      <SideNav
                        name={me.name}
                        email={me.email}
                        unread={unread}
                        initiallyCollapsed={isSideNavCollapsed(
                          (await cookies()).get(SIDENAV_COOKIE)?.value,
                        )}
                        showTrackers={showTrackers}
                        showAutomations={showAutomations}
                        showAnalytics={showAnalytics}
                        showAssistant={showAssistant}
                        showAiReports={showAiReports}
                        showInbox={showInbox}
                        showCalendar={showCalendar}
                        showDocs={showDocs}
                        showTasks={showTasks}
                        showNotes={showNotes}
                        flatMenu={isManager}
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        {me.actingSuperAdmin && (
                          <ImpersonationBanner
                            actingAsName={me.name}
                            superAdminName={me.actingSuperAdmin.name}
                          />
                        )}
                        {!me.actingSuperAdmin &&
                          me.homeAccessLevel &&
                          me.homeAccessLevel !== me.accessLevel && (
                            <RoleSwitchBanner
                              currentLevel={me.accessLevel}
                              homeLevel={me.homeAccessLevel}
                            />
                          )}
                        {!me.actingSuperAdmin && (
                          <NotificationPrompt publicKey={vapidPublicKey()} />
                        )}
                        <main className="mx-auto w-full max-w-[560px] flex-1 px-4 pt-6 pb-28 lg:max-w-none lg:px-4 lg:pt-4 lg:pb-4 2xl:px-6">
                          {children}
                        </main>
                      </div>
                      <BottomNav unread={unread} hideTabs={isManager ? ["tasks", "notes"] : []} />
                      <LiveRefresh meId={me.id} />
                      <BackNav />
                      <PollRefresh />
                      <PullToRefresh />
                      <AppInstallBeacon />
                    </div>
                  </SwitchAccountProvider>
                </SearchProvider>
              </TaskSheetProvider>
            </WorkCalendarProvider>
          </PeoplePhotosProvider>
        </PresenceProvider>
      </AlertsProvider>
    </NextIntlClientProvider>
  );
}
