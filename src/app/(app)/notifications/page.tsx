import { BellOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { IST_TIME_ZONE } from "@/lib/dates";
import { INBOX_FILTERS, matchesInbox, type InboxFilter } from "@/lib/inbox";
import { cn } from "@/lib/utils";
import { loadNotifications } from "@/server/notification-queries";
import { markAllReadAction, openNotificationAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("alerts"))("title") };
}

/**
 * Inbox (the bell list): newest first, with filters (Unread, Mentions & replies,
 * Approvals, Given to me, Updates). Tapping an item marks it read and opens it.
 */
export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const t = await getTranslations("alerts");
  const format = await getFormatter();
  const { show: raw } = await searchParams;
  const show: InboxFilter = INBOX_FILTERS.includes(raw as InboxFilter)
    ? (raw as InboxFilter)
    : "all";
  const all = await loadNotifications(150);
  const unread = all.filter((n) => !n.read).length;
  const items = all.filter((n) => matchesInbox(n, show));

  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeader
        page="inbox"
        title={t("title")}
        subtitle={t("intro")}
        stats={[{ label: t("filters.unread"), value: unread, alert: unread > 0 }]}
        actions={
          unread > 0 && (
            <form action={markAllReadAction}>
              <Button type="submit" variant="secondary">
                {t("markAllRead")}
              </Button>
            </form>
          )
        }
      />

      <nav
        aria-label={t("title")}
        className="-mx-4 no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
      >
        {INBOX_FILTERS.map((f) => {
          const count = all.filter((n) => !n.read && matchesInbox(n, f)).length;
          return (
            <Link
              key={f}
              href={f === "all" ? "/notifications" : `/notifications?show=${f}`}
              aria-current={show === f ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 font-semibold whitespace-nowrap",
                show === f
                  ? "border-ink bg-ink text-ink-foreground"
                  : "border-line bg-surface hover:bg-sunken",
              )}
            >
              {t(`filters.${f}`)}
              {count > 0 && f !== "unread" && (
                <span className="rounded-full bg-red px-1.5 text-xs leading-5 font-bold text-white">
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-12 text-center text-muted">
          <BellOff className="size-8" aria-hidden />
          <p>{show === "all" ? t("empty") : t("emptyFilter")}</p>
        </div>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((n) => (
            <li key={n.id} className="border-b border-line last:border-b-0">
              <form action={openNotificationAction.bind(null, n.id)}>
                <button
                  type="submit"
                  className={cn(
                    "flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left hover:bg-sunken",
                    !n.read && "bg-ink/5",
                  )}
                >
                  <span
                    className={cn(
                      "mt-2 size-2.5 shrink-0 rounded-full",
                      n.read ? "bg-transparent" : "bg-ink",
                    )}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("break-words", !n.read && "font-semibold")}>
                      {!n.read && <span className="sr-only">{t("new")}: </span>}
                      {n.title}
                    </span>
                    {n.body && <span className="break-words text-muted">{n.body}</span>}
                    <span className="mt-0.5 text-sm text-muted">
                      {format.dateTime(new Date(n.createdAt), {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                        timeZone: IST_TIME_ZONE,
                      })}
                    </span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
