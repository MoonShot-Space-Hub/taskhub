"use client";

import {
  BarChart3,
  BookOpen,
  Bot,
  CalendarDays,
  ChartNoAxesColumn,
  CheckSquare,
  FileText,
  GraduationCap,
  HelpCircle,
  House,
  Inbox,
  KanbanSquare,
  MessageCircle,
  Mic,
  Newspaper,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { type CSSProperties, Fragment, useState } from "react";
import { AnnouncementsLink } from "@/components/announcements/announcements-link";
import { InstallAppButton } from "@/components/layout/install-app-button";
import { BellLink, useBellCount } from "@/components/notifications/alerts-provider";
import { SearchButton } from "@/components/search/search-dialog";
import { NAV_PAGE, PAGE_COLORS } from "@/lib/page-theme";
import { SIDENAV_COOKIE } from "@/lib/sidenav";
import { cn } from "@/lib/utils";

/** A menu entry's own colour (owner, 2026-12-12), shared with its page banner + 3D icon. */
function tabColor(key: string): CSSProperties {
  const page = NAV_PAGE[key];
  return { "--tab": page ? PAGE_COLORS[page] : "var(--ink)" } as CSSProperties;
}

// Golden rule 1 (changed by the owner 2026-10-17): five main places —
// Home · Tasks · Messages · Notes · Me. Phones: big bottom buttons. Computers: a side menu.
// Phones since 2026-12-18 (owner): Home · Tasks · [Record] · Messages · Me — Notes left
// the bar ("no one will write anything in notes"); the red Record button sits exactly
// in the middle. Computers keep Notes in the side menu.
const TABS = [
  { href: "/", key: "home", Icon: House },
  { href: "/tasks", key: "tasks", Icon: CheckSquare },
  { href: "/messages", key: "messages", Icon: MessageCircle },
  { href: "/me", key: "me", Icon: UserRound },
] as const;

function useActiveTab() {
  const pathname = usePathname();
  return (href: string, key: string) =>
    href === "/"
      ? pathname === "/" || pathname.startsWith("/notifications")
      : pathname === href ||
        pathname.startsWith(`${href}/`) ||
        (key === "notes" &&
          (pathname.startsWith("/routine") || pathname.startsWith("/recordings"))) ||
        (key === "me" &&
          (pathname.startsWith("/admin") ||
            pathname.startsWith("/tools") ||
            pathname.startsWith("/guide") ||
            pathname.startsWith("/reports") ||
            pathname.startsWith("/trainings") ||
            pathname.startsWith("/trackers") ||
            pathname.startsWith("/analytics") ||
            pathname.startsWith("/assistant"))) ||
        (key === "tasks" && pathname.startsWith("/meetings"));
}

/**
 * Phones: the five main buttons, except for the Manager — a decision-maker's account
 * only needs Home · Messages · Me there too (owner, 2026-11-26 audit follow-up: "remove
 * task and notes also"). Tasks and Notes stay reachable through tiles and links
 * elsewhere (e.g. tapping "Overdue" on Home); they just aren't pinned to a button.
 */
export function BottomNav({
  unread,
  hideTabs = [],
}: {
  unread: number;
  hideTabs?: readonly string[];
}) {
  const t = useTranslations("nav");
  const isActive = useActiveTab();
  const bell = useBellCount();
  const tabs = TABS.filter((tab) => !hideTabs.includes(tab.key));
  // Exactly in the middle needs an even number of tabs (the Manager's short bar has 3).
  const withRecord = tabs.length % 2 === 0;
  const recordActive = usePathname().startsWith("/recordings");

  return (
    <nav
      aria-label={t("main")}
      className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul
        className={cn(
          "mx-auto grid max-w-[560px] grid-cols-4",
          withRecord && "grid-cols-5",
          tabs.length === 3 && "grid-cols-3",
        )}
      >
        {tabs.map(({ href, key, Icon }, index) => {
          const active = isActive(href, key);
          return (
            <Fragment key={href}>
              {/* Record a meeting: red button exactly in the middle (owner, 2026-12-18).
                  Opens the recorder; recording starts only on its own big button. */}
              {withRecord && index === tabs.length / 2 && (
                <li>
                  <Link
                    href="/recordings"
                    prefetch={false}
                    aria-label={t("recordMeeting")}
                    aria-current={recordActive ? "page" : undefined}
                    className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold text-red sm:text-sm"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-red text-white shadow-sm active:scale-95">
                      <Mic className="size-5" strokeWidth={2.5} aria-hidden />
                    </span>
                    {t("record")}
                  </Link>
                </li>
              )}
              <li>
                <Link
                  href={href}
                  // No prefetch: every refresh (live update, 15/45 s check, save) clears
                  // Next's prefetch cache, which re-prefetched every visible menu page —
                  // one full Worker render per link, each time (2026-12-01).
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  style={tabColor(key)}
                  className={cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold sm:text-sm",
                    active
                      ? "text-[color-mix(in_srgb,var(--tab)_var(--tint-text),var(--text))]"
                      : "text-muted hover:text-text",
                  )}
                >
                  <span className="relative">
                    <Icon
                      className="size-6 text-[color-mix(in_srgb,var(--tab),var(--tint-mix)_var(--tint-lift))]"
                      strokeWidth={active ? 2.5 : 2}
                      aria-hidden
                    />
                    {key === "messages" && (
                      <UnreadBadge count={unread} className="absolute -top-2 -right-3" />
                    )}
                    {key === "home" && (
                      <UnreadBadge
                        count={bell}
                        kind="alerts"
                        className="absolute -top-2 -right-3"
                      />
                    )}
                  </span>
                  {t(key)}
                  {/* Underline so the current tab is not shown by colour alone. */}
                  <span
                    className={cn(
                      "h-1 w-8 rounded-full",
                      active
                        ? "bg-[color-mix(in_srgb,var(--tab),var(--tint-mix)_var(--tint-lift))]"
                        : "bg-transparent",
                    )}
                    aria-hidden
                  />
                </Link>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Computers: one side menu in groups (Version 1.3) — My work · Talk · Knowledge · Me —
 * with search at the top. Phones keep the five bottom buttons.
 *
 * Trackers and Automations are left out for someone who genuinely has nothing to do on
 * that page (no tracker they may use; no team they may set rules for) — owner, 2026-11-24.
 * Analytics, Assistant and AI reports are also left out for an Employee or HOD unless
 * they were personally granted AI access (owner, 2026-11-25). The Manager's side menu
 * is trimmed further still, with no group headers at all — one open list (owner,
 * 2026-11-26: "dont keep category like talk my work knowledge and you all in one keep
 * it open only"). Guide is gone from this list (owner, 2026-11-27: "remove guide") —
 * it stays reachable from the Me screen's own link either way. Trainings was dropped
 * the same day ("remove traning manger level ascces") but came back (owner, 2026-12-05:
 * "let the manger level people to see the training session") — the Manager already had
 * full read access to every training via can_read_training_for()'s leader bypass, this
 * was only ever the missing menu link.
 */
function sideGroups(
  show: {
    trackers: boolean;
    automations: boolean;
    analytics: boolean;
    assistant: boolean;
    aiReports: boolean;
    inbox: boolean;
    calendar: boolean;
    docs: boolean;
    tasks: boolean;
    notes: boolean;
  },
  flat = false,
) {
  if (flat) {
    // SOPs stays (owner, 2026-11-26: "let sop and traning session be there for
    // manager level people" — a correction to an earlier follow-up that had
    // dropped it). Trainings and Guide are gone again since (owner, 2026-11-27).
    // Updates too (owner, 2026-12-17: "the management can't see Updates").
    return [
      {
        key: "",
        items: [
          { href: "/", key: "home", Icon: House },
          { href: "/messages", key: "messages", Icon: MessageCircle },
          { href: "/sops", key: "sops", Icon: BookOpen },
          { href: "/trainings", key: "trainings", Icon: GraduationCap },
          { href: "/news", key: "news", Icon: Newspaper },
          { href: "/me", key: "me", Icon: UserRound },
        ],
      },
    ];
  }
  return [
    {
      key: "myWork",
      items: [
        { href: "/", key: "home", Icon: House },
        ...(show.tasks ? [{ href: "/tasks", key: "tasks", Icon: CheckSquare }] : []),
        ...(show.inbox ? [{ href: "/notifications", key: "inbox", Icon: Inbox }] : []),
        ...(show.calendar
          ? [{ href: "/tasks/calendar", key: "calendar", Icon: CalendarDays }]
          : []),
        ...(show.trackers ? [{ href: "/trackers", key: "trackers", Icon: KanbanSquare }] : []),
        ...(show.analytics ? [{ href: "/analytics", key: "analytics", Icon: BarChart3 }] : []),
        ...(show.assistant ? [{ href: "/assistant", key: "assistant", Icon: Bot }] : []),
        ...(show.aiReports ? [{ href: "/reports", key: "reports", Icon: ChartNoAxesColumn }] : []),
        { href: "/trainings", key: "trainings", Icon: GraduationCap },
      ],
    },
    { key: "talk", items: [{ href: "/messages", key: "messages", Icon: MessageCircle }] },
    {
      key: "knowledge",
      items: [
        ...(show.notes ? [{ href: "/notes", key: "notes", Icon: NotebookPen }] : []),
        ...(show.docs ? [{ href: "/docs", key: "docs", Icon: FileText }] : []),
        { href: "/sops", key: "sops", Icon: BookOpen },
        { href: "/news", key: "news", Icon: Newspaper },
      ],
    },
    {
      key: "you",
      items: [
        { href: "/me", key: "me", Icon: UserRound },
        ...(show.automations ? [{ href: "/automations", key: "automations", Icon: Zap }] : []),
        { href: "/guide", key: "guide", Icon: HelpCircle },
      ],
    },
  ];
}

function useSideActive() {
  const pathname = usePathname();
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  return (key: string) => {
    switch (key) {
      case "home":
        return pathname === "/";
      case "tasks":
        return (under("/tasks") && !under("/tasks/calendar")) || under("/meetings");
      case "inbox":
        return under("/notifications");
      case "calendar":
        return under("/tasks/calendar") || under("/me/calendar");
      case "trackers":
        return under("/trackers");
      case "analytics":
        return under("/analytics");
      case "assistant":
        return under("/assistant");
      case "reports":
        return under("/reports");
      case "trainings":
        return under("/trainings");
      case "automations":
        return under("/automations");
      case "guide":
        return under("/guide");
      case "messages":
        return under("/messages");
      case "notes":
        return under("/notes") || under("/routine");
      case "docs":
        return under("/docs");
      case "sops":
        return under("/sops");
      case "news":
        return under("/news");
      case "me":
        return (under("/me") && !under("/me/calendar")) || under("/admin") || under("/tools");
      default:
        return false;
    }
  };
}

/**
 * Computer side menu. The button at the top hides it to icons only (more room for the
 * page) or expands it again; the choice is remembered on this device (cookie, so the
 * page opens the same way without a jump).
 */
export function SideNav({
  name,
  email,
  unread,
  initiallyCollapsed = false,
  showTrackers = true,
  showAutomations = true,
  showAnalytics = true,
  showAssistant = true,
  showAiReports = true,
  showInbox = true,
  showCalendar = true,
  showDocs = true,
  showTasks = true,
  showNotes = true,
  flatMenu = false,
}: {
  name: string;
  email: string;
  unread: number;
  initiallyCollapsed?: boolean;
  showTrackers?: boolean;
  showAutomations?: boolean;
  showAnalytics?: boolean;
  showAssistant?: boolean;
  showAiReports?: boolean;
  showInbox?: boolean;
  showCalendar?: boolean;
  showDocs?: boolean;
  showTasks?: boolean;
  showNotes?: boolean;
  /** One open list, no group headers (owner, 2026-11-26: for the Manager). */
  flatMenu?: boolean;
}) {
  const t = useTranslations("nav");
  const tApp = useTranslations("app");
  const isActive = useSideActive();
  const bell = useBellCount();
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  const groups = sideGroups(
    {
      trackers: showTrackers,
      automations: showAutomations,
      analytics: showAnalytics,
      assistant: showAssistant,
      aiReports: showAiReports,
      inbox: showInbox,
      calendar: showCalendar,
      docs: showDocs,
      tasks: showTasks,
      notes: showNotes,
    },
    flatMenu,
  );

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDENAV_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      data-nav-theme="royal"
      className={cn(
        "app-side-nav glass sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line transition-[width] duration-200 lg:flex",
        collapsed ? "w-[4.5rem]" : "w-64",
      )}
    >
      <div
        className={cn("flex items-center gap-2 pt-6 pb-3", collapsed ? "flex-col px-2" : "px-5")}
      >
        <Link
          href="/"
          className="flex min-w-0 flex-1 items-center gap-3"
          aria-label={collapsed ? tApp("name") : undefined}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={36} height={36} className="rounded-lg" />
          {!collapsed && <span className="truncate text-lg font-bold">{tApp("name")}</span>}
        </Link>
        {collapsed && <AnnouncementsLink className="size-11 shrink-0 border-0" />}
        <BellLink className="size-11 shrink-0" />
      </div>
      <div className={cn("pb-2", collapsed ? "flex justify-center px-2" : "px-3")}>
        {collapsed ? (
          <SearchButton compact className="size-11" />
        ) : (
          // 📢 sits beside search here, so the app name above has room.
          <div className="flex items-center gap-2">
            <SearchButton className="min-w-0 flex-1" />
            <AnnouncementsLink className="size-11 shrink-0" />
          </div>
        )}
      </div>
      <nav
        aria-label={t("main")}
        className={cn("flex-1 overflow-y-auto pb-3", collapsed ? "px-2" : "px-3")}
      >
        {groups.map((group) => (
          <div key={group.key || "flat"} className="mt-2 first:mt-1">
            {group.key && (
              <p
                className={cn(
                  "mb-1 px-4 text-xs font-bold tracking-wide text-muted uppercase",
                  collapsed && "sr-only",
                )}
              >
                {t(`groups.${group.key}`)}
              </p>
            )}
            <ul className="flex flex-col gap-1">
              {group.items.map(({ href, key, Icon }) => {
                const active = isActive(key);
                const count = key === "messages" ? unread : key === "inbox" ? bell : 0;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      prefetch={false}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? t(key) : undefined}
                      style={tabColor(key)}
                      className={cn(
                        "relative flex min-h-11 items-center gap-3 rounded-xl text-base font-semibold transition-all duration-200",
                        collapsed ? "justify-center" : "border-l-4 px-4",
                        active
                          ? // Each tab in its own colour (owner, 2026-12-12), matching its
                            // page banner and 3D icon. A tinted pill with a solid edge and
                            // dark text in that colour stays readable for light colours
                            // (amber, lime, cyan) too; the soft shadow + bright top edge
                            // keep the gently raised look (owner, 2026-12-10).
                            "border-[color-mix(in_srgb,var(--tab),var(--tint-mix)_var(--tint-lift))] bg-[color-mix(in_srgb,var(--tab)_16%,var(--surface))] text-[color-mix(in_srgb,var(--tab)_var(--tint-text),var(--text))] shadow-[0_3px_10px_color-mix(in_srgb,var(--tab)_25%,transparent),inset_0_1px_0_rgba(255,255,255,0.6)]"
                          : "border-transparent text-muted hover:bg-[color-mix(in_srgb,var(--tab)_8%,var(--surface))] hover:text-text",
                      )}
                    >
                      <Icon
                        className="size-5 shrink-0 text-[color-mix(in_srgb,var(--tab),var(--tint-mix)_var(--tint-lift))]"
                        strokeWidth={active ? 2.5 : 2}
                        aria-hidden
                      />
                      <span className={cn(collapsed && "sr-only")}>{t(key)}</span>
                      {(key === "messages" || key === "inbox") && (
                        <UnreadBadge
                          count={count}
                          kind={key === "inbox" ? "alerts" : "messages"}
                          className={collapsed ? "absolute top-0.5 right-0.5" : "ml-auto"}
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className={cn("pb-3", collapsed ? "flex justify-center px-2" : "px-3")}>
        <InstallAppButton compact={collapsed} />
      </div>
      <div
        className={cn(
          "flex items-center gap-2 border-t border-line",
          collapsed ? "justify-center px-2 py-3" : "px-3 py-3",
        )}
      >
        {!collapsed && (
          <div className="min-w-0 flex-1 px-2">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted">{email}</p>
          </div>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t("expandMenu") : t("hideMenu")}
          title={collapsed ? t("expandMenu") : t("hideMenu")}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-sunken hover:text-text"
        >
          <ToggleIcon className="size-5" aria-hidden />
        </button>
      </div>
    </aside>
  );
}

/** Unread count; the number is spoken too, not only shown in colour. */
function UnreadBadge({
  count,
  kind = "messages",
  className,
}: {
  count: number;
  kind?: "messages" | "alerts";
  className?: string;
}) {
  const t = useTranslations(kind);
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-red px-1.5 text-xs leading-5 font-bold text-white",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {t("unread", { count })}</span>
    </span>
  );
}
