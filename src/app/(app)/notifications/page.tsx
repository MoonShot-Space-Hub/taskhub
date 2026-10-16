import { BellOff } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { IST_TIME_ZONE } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { loadNotifications } from "@/server/notification-queries";
import { markAllReadAction, openNotificationAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("alerts"))("title") };
}

/** The bell list: newest first; tapping an item marks it read and opens what it is about. */
export default async function NotificationsPage() {
  const t = await getTranslations("alerts");
  const format = await getFormatter();
  const items = await loadNotifications();
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <Button type="submit" variant="secondary">
              {t("markAllRead")}
            </Button>
          </form>
        )}
      </header>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-12 text-center text-muted">
          <BellOff className="size-8" aria-hidden />
          <p>{t("empty")}</p>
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
