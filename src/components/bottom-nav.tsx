"use client";

import { BookOpen, CheckSquare, House, MessageCircle, NotebookPen, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BellLink, useBellCount } from "@/components/notifications/alerts-provider";
import { cn } from "@/lib/utils";

// Golden rule 1 (changed by the owner 2026-10-17): five main places —
// Home · Tasks · Messages · Notes · Me. Phones: big bottom buttons. Computers: a side menu.
const TABS = [
  { href: "/", key: "home", Icon: House },
  { href: "/tasks", key: "tasks", Icon: CheckSquare },
  { href: "/messages", key: "messages", Icon: MessageCircle },
  { href: "/notes", key: "notes", Icon: NotebookPen },
  { href: "/me", key: "me", Icon: UserRound },
] as const;

function useActiveTab() {
  const pathname = usePathname();
  return (href: string, key: string) =>
    href === "/"
      ? pathname === "/" || pathname.startsWith("/notifications")
      : pathname === href ||
        pathname.startsWith(`${href}/`) ||
        (key === "notes" && pathname.startsWith("/routine")) ||
        (key === "me" && (pathname.startsWith("/admin") || pathname.startsWith("/tools"))) ||
        (key === "tasks" && pathname.startsWith("/meetings"));
}

export function BottomNav({ unread }: { unread: number }) {
  const t = useTranslations("nav");
  const isActive = useActiveTab();
  const bell = useBellCount();

  return (
    <nav
      aria-label={t("main")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-[560px] grid-cols-5">
        {TABS.map(({ href, key, Icon }) => {
          const active = isActive(href, key);
          return (
            <li key={href}>
              <Link
                href={href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold sm:text-sm",
                  active ? "text-ink" : "text-muted hover:text-text",
                )}
              >
                <span className="relative">
                  <Icon className="size-6" strokeWidth={active ? 2.5 : 2} aria-hidden />
                  {key === "messages" && (
                    <UnreadBadge count={unread} className="absolute -top-2 -right-3" />
                  )}
                  {key === "home" && (
                    <UnreadBadge count={bell} kind="alerts" className="absolute -top-2 -right-3" />
                  )}
                </span>
                {t(key)}
                {/* Underline so the current tab is not shown by colour alone. */}
                <span
                  className={cn("h-1 w-8 rounded-full", active ? "bg-ink" : "bg-transparent")}
                  aria-hidden
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav({ name, email, unread }: { name: string; email: string; unread: number }) {
  const t = useTranslations("nav");
  const tApp = useTranslations("app");
  const isActive = useActiveTab();

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
      <div className="flex items-center gap-2 px-5 py-6">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={36} height={36} className="rounded-lg" />
          <span className="truncate text-lg font-bold">{tApp("name")}</span>
        </Link>
        <BellLink className="size-11 shrink-0" />
      </div>
      <nav aria-label={t("main")} className="flex-1 px-3">
        <ul className="flex flex-col gap-1">
          {TABS.map(({ href, key, Icon }) => {
            const active = isActive(href, key);
            return (
              <li key={href}>
                <Link
                  href={href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-xl border-l-4 px-4 text-base font-semibold",
                    active
                      ? "border-ink bg-ink/10 text-ink"
                      : "border-transparent text-muted hover:bg-sunken hover:text-text",
                  )}
                >
                  <Icon className="size-5" strokeWidth={active ? 2.5 : 2} aria-hidden />
                  {t(key)}
                  {key === "messages" && <UnreadBadge count={unread} className="ml-auto" />}
                </Link>
              </li>
            );
          })}
        </ul>
        {/* SOPs: its own place on computers (phones open it from a card on Home). */}
        <p className="mt-6 mb-2 px-4 text-xs font-bold tracking-wide text-muted uppercase">
          {t("library")}
        </p>
        <Link
          href="/sops"
          prefetch
          aria-current={isActive("/sops", "sops") ? "page" : undefined}
          className={cn(
            "flex min-h-12 items-center gap-3 rounded-xl border-l-4 px-4 text-base font-semibold",
            isActive("/sops", "sops")
              ? "border-ink bg-ink/10 text-ink"
              : "border-transparent text-muted hover:bg-sunken hover:text-text",
          )}
        >
          <BookOpen className="size-5" aria-hidden />
          {t("sops")}
        </Link>
      </nav>
      <div className="border-t border-line px-5 py-4">
        <p className="truncate font-semibold">{name}</p>
        <p className="truncate text-sm text-muted">{email}</p>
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
