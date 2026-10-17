"use client";

import {
  Check,
  CheckCheck,
  Megaphone,
  MessageCirclePlus,
  Pin,
  PinOff,
  Search,
  Users,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { setPinnedAction } from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { fileKind } from "@/lib/chat-files";
import { relativeDay } from "@/lib/dates";
import { parseSystemEvent, systemEventText } from "@/lib/system-event";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/message-queries";
import { NewChatSheet } from "./new-chat-sheet";
import { useOnline } from "./presence-provider";

export function conversationTitle(
  c: Pick<ConversationSummary, "kind" | "title" | "teamId" | "otherEmployeeId">,
  names: { people: Record<string, string>; teams: Record<string, string> },
) {
  if (c.kind === "dm") return names.people[c.otherEmployeeId ?? ""] ?? "—";
  if (c.kind === "team") return names.teams[c.teamId ?? ""] ?? c.title;
  return c.title;
}

/** Chats, WhatsApp style: search, pinned on top, newest first, unread bubbles, ✓✓. */
export function ConversationList({ conversations }: { conversations: ConversationSummary[] }) {
  const t = useTranslations("messages");
  const tg = useTranslations("groups");
  const format = useFormatter();
  const pathname = usePathname();
  const { names, meId } = useTaskSheet();
  const online = useOnline();
  const [sheet, setSheet] = useState<null | "person" | "group">(null);
  const [query, setQuery] = useState("");
  const [, startTransition] = useTransition();

  const when = (iso: string) => {
    const d = new Date(iso);
    const rel = relativeDay(iso);
    if (rel === "today") return format.dateTime(d, { hour: "numeric", minute: "2-digit" });
    if (rel === "yesterday") return t("yesterday");
    return format.dateTime(d, { day: "numeric", month: "short" });
  };

  const icon = (kind: ConversationSummary["kind"]) =>
    kind === "announcement" ? (
      <Megaphone className="size-5" aria-hidden />
    ) : kind === "team" ? (
      <UsersRound className="size-5" aria-hidden />
    ) : kind === "group" ? (
      <Users className="size-5" aria-hidden />
    ) : null;

  const shown = conversations.filter((c) =>
    query.trim()
      ? conversationTitle(c, names).toLowerCase().includes(query.trim().toLowerCase())
      : true,
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSheet("person")}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-wa-green px-3 font-semibold text-white"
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

      <label className="relative block">
        <span className="sr-only">{t("searchChats")}</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchChats")}
          className="min-h-11 w-full rounded-full border border-line bg-sunken pr-4 pl-10 text-base placeholder:text-muted"
        />
      </label>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {shown.length === 0 && (
          <li className="px-4 py-6 text-center text-muted">
            {query ? t("noChatsFound") : t("noChats")}
          </li>
        )}
        {shown.map((c) => {
          const active = pathname === `/messages/${c.id}`;
          const title = conversationTitle(c, names);
          const mineLast = c.lastSenderId === meId;
          const read =
            mineLast && c.othersReadAt && c.lastMessageAt && c.othersReadAt >= c.lastMessageAt;
          const filePart = c.lastFileMime
            ? fileKind(c.lastFileMime) === "image"
              ? `📷 ${t("photo")}`
              : fileKind(c.lastFileMime) === "audio"
                ? `🎤 ${t("voiceMessage")}`
                : `📄 ${t("document")}`
            : "";
          const event = parseSystemEvent(c.lastBody);
          const text = event
            ? systemEventText(
                event,
                (id) => (id === meId ? t("you") : (names.people[id] ?? "—")),
                (key, values) => tg(key as "sys.created", values),
              )
            : c.lastBody || filePart;
          const who =
            !event && !mineLast && c.kind !== "dm" && c.lastSenderId
              ? `${(names.people[c.lastSenderId] ?? "").split(" ")[0]}: `
              : "";
          return (
            <li key={c.id} className="group relative border-b border-line last:border-b-0">
              <Link
                href={`/messages/${c.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[4.5rem] items-center gap-3 py-2.5 pr-12 pl-3 hover:bg-sunken",
                  active && "bg-sunken",
                )}
              >
                <span
                  className={cn(
                    "relative flex size-12 shrink-0 items-center justify-center rounded-full text-lg font-bold",
                    c.kind === "announcement"
                      ? "bg-haldi/15 text-haldi"
                      : "bg-wa-green/15 text-wa-green",
                  )}
                  aria-hidden
                >
                  {icon(c.kind) ?? title.slice(0, 1).toUpperCase()}
                  {c.kind === "dm" && c.otherEmployeeId && online.has(c.otherEmployeeId) && (
                    <span className="absolute right-0 bottom-0 size-3.5 rounded-full border-2 border-surface bg-wa-green" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{title}</span>
                    {c.lastMessageAt && (
                      <span
                        className={cn(
                          "shrink-0 text-xs",
                          c.unread > 0 ? "font-semibold text-wa-green" : "text-muted",
                        )}
                      >
                        {when(c.lastMessageAt)}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 text-sm text-muted">
                      {mineLast &&
                        (read ? (
                          <CheckCheck
                            className="size-4 shrink-0 text-tick-read"
                            aria-label={t("read")}
                          />
                        ) : (
                          <Check className="size-4 shrink-0" aria-label={t("sent")} />
                        ))}
                      <span className="truncate">
                        {text ? `${who}${text}` : t("noMessagesYet")}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {c.pinned && <Pin className="size-3.5 text-muted" aria-label={t("pinned")} />}
                      {c.unread > 0 && (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-wa-green px-1.5 text-xs leading-5 font-bold text-white">
                          {c.unread}
                          <span className="sr-only"> {t("unread", { count: c.unread })}</span>
                        </span>
                      )}
                    </span>
                  </span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => void (await setPinnedAction(c.id, !c.pinned)))
                }
                className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted opacity-60 hover:bg-sunken hover:opacity-100 focus-visible:opacity-100"
                aria-label={
                  c.pinned ? t("unpinChat", { name: title }) : t("pinChat", { name: title })
                }
              >
                {c.pinned ? (
                  <PinOff className="size-4" aria-hidden />
                ) : (
                  <Pin className="size-4" aria-hidden />
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {sheet && <NewChatSheet mode={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
