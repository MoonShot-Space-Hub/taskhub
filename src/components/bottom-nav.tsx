"use client";

import { CheckSquare, House, MessageCircle, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

// Golden rule 1: exactly four big bottom buttons.
const TABS = [
  { href: "/", key: "home", Icon: House },
  { href: "/tasks", key: "tasks", Icon: CheckSquare },
  { href: "/messages", key: "messages", Icon: MessageCircle },
  { href: "/me", key: "me", Icon: UserRound },
] as const;

export function BottomNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label={t("main")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-[560px] grid-cols-4">
        {TABS.map(({ href, key, Icon }) => {
          const active = isActive(href) || (key === "me" && pathname.startsWith("/admin"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-sm font-semibold",
                  active ? "text-ink" : "text-muted hover:text-text",
                )}
              >
                <Icon className="size-6" strokeWidth={active ? 2.5 : 2} aria-hidden />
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
