"use client";

import { Megaphone, MessageCirclePlus, Users, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/message-queries";
import { NewChatSheet } from "./new-chat-sheet";

export function conversationTitle(
  c: Pick<ConversationSummary, "kind" | "title" | "teamId" | "otherEmployeeId">,
  names: { people: Record<string, string>; teams: Record<string, string> },
) {
  if (c.kind === "dm") return names.people[c.otherEmployeeId ?? ""] ?? "—";
  if (c.kind === "team") return names.teams[c.teamId ?? ""] ?? c.title;
  return c.title;
}

/** Chats: announcements and team groups first, then direct messages and groups. */
export function ConversationList({ conversations }: { conversations: ConversationSummary[] }) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const pathname = usePathname();
  const { names, meId } = useTaskSheet();
  const [sheet, setSheet] = useState<null | "person" | "group">(null);

  const when = (iso: string) => {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? format.dateTime(d, { hour: "numeric", minute: "2-digit" })
      : format.dateTime(d, { day: "numeric", month: "short" });
  };

  const icon = (kind: ConversationSummary["kind"]) =>
    kind === "announcement" ? (
      <Megaphone className="size-5" aria-hidden />
    ) : kind === "team" ? (
      <UsersRound className="size-5" aria-hidden />
    ) : kind === "group" ? (
      <Users className="size-5" aria-hidden />
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSheet("person")}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-ink px-3 font-semibold text-ink-foreground"
        >
          <MessageCirclePlus className="size-5" aria-hidden /> {t("newChat")}
        </button>
        <button
          type="button"
          onClick={() => setSheet("group")}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 font-semibold hover:bg-sunken"
        >
          <Users className="size-5" aria-hidden /> {t("newGroup")}
        </button>
      </div>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {conversations.length === 0 && (
          <li className="px-4 py-6 text-center text-muted">{t("noChats")}</li>
        )}
        {conversations.map((c) => {
          const active = pathname === `/messages/${c.id}`;
          const title = conversationTitle(c, names);
          const preview = c.lastBody
            ? `${c.lastSenderId === meId ? `${t("you")}: ` : c.kind !== "dm" && c.lastSenderId ? `${names.people[c.lastSenderId] ?? ""}: ` : ""}${c.lastBody}`
            : t("noMessagesYet");
          return (
            <li key={c.id} className="border-b border-line last:border-b-0">
              <Link
                href={`/messages/${c.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-sunken",
                  active && "bg-ink/10",
                )}
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-full font-bold",
                    c.kind === "announcement" ? "bg-haldi/15 text-haldi" : "bg-ink/10 text-ink",
                  )}
                  aria-hidden
                >
                  {icon(c.kind) ?? title.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate", c.unread > 0 ? "font-bold" : "font-semibold")}>
                      {title}
                    </span>
                    {c.lastMessageAt && (
                      <span className="shrink-0 text-xs text-muted">{when(c.lastMessageAt)}</span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={cn("truncate text-sm", c.unread > 0 ? "text-text" : "text-muted")}
                    >
                      {preview}
                    </span>
                    {c.unread > 0 && (
                      <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-red px-1.5 text-xs leading-5 font-bold text-white">
                        {c.unread}
                        <span className="sr-only"> {t("unread", { count: c.unread })}</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {sheet && <NewChatSheet mode={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
