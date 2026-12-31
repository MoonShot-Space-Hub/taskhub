"use client";

import {
  Archive,
  Trash2,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CircleDot,
  MoreVertical,
  Palette,
  Star,
  MessageCirclePlus,
  Pin,
  PinOff,
  Search,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
} from "react";
import {
  searchMessagesAction,
  deleteChatForMeAction,
  setArchivedAction,
  setMarkedUnreadAction,
  setMutedAction,
  setPinnedAction,
} from "@/app/(app)/messages/actions";
import type { SearchHit } from "@/server/chat-extras";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { fileKind } from "@/lib/chat-files";
import { readDraftsSnapshot, subscribeDrafts } from "@/lib/chat-draft";
import { stripFormatting } from "@/lib/chat-format";
import type { ChatSkin } from "@/lib/chat-theme";
import { relativeDay } from "@/lib/dates";
import { parseSystemEvent, systemEventText } from "@/lib/system-event";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/message-queries";
import { ChatThemeSheet } from "./chat-theme-sheet";
import { ConversationAvatar, seedColorIndex } from "./conversation-avatar";
import { NewChatSheet } from "./new-chat-sheet";
import { useOnline } from "./presence-provider";

/**
 * Chat list filters (owner, 2026-12-03): All · Personal · Groups — a premium segmented
 * control, replacing the old All/Unread/Groups pill row. "Personal" is one-to-one DMs
 * only; "Groups" holds every group chat — groups people made, the company channels
 * (MV announcements included) and the team groups. The standalone "Unread" filter is
 * gone, but each chat's own unread badge/count (below) is untouched.
 */
const FILTERS = ["all", "personal", "group"] as const;
type ChatFilter = (typeof FILTERS)[number];

const menuItem =
  "inline-flex min-h-10 pointer-coarse:min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken";

export function conversationTitle(
  c: Pick<ConversationSummary, "kind" | "title" | "teamId" | "otherEmployeeId">,
  names: { people: Record<string, string>; teams: Record<string, string> },
) {
  if (c.kind === "dm") return names.people[c.otherEmployeeId ?? ""] ?? "—";
  if (c.kind === "team") return names.teams[c.teamId ?? ""] ?? c.title;
  return c.title;
}

/** Chats, WhatsApp style: search, pinned on top, newest first, unread bubbles, ✓✓. */
export function ConversationList({
  conversations,
  mySkin,
  companySkin,
}: {
  conversations: ConversationSummary[];
  /** The chat theme I picked on this device; null = the company's. */
  mySkin: ChatSkin | null;
  companySkin: ChatSkin;
}) {
  const [themeOpen, setThemeOpen] = useState(false);
  const t = useTranslations("messages");
  const tg = useTranslations("groups");
  const format = useFormatter();
  const pathname = usePathname();
  const { names, meId } = useTaskSheet();
  const online = useOnline();
  const [sheet, setSheet] = useState<null | "person" | "group">(null);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [, startTransition] = useTransition();
  // Half-typed messages on this device ("Draft: …"), like WhatsApp.
  const draftsJson = useSyncExternalStore(subscribeDrafts, readDraftsSnapshot, () => "{}");
  const drafts = useMemo(() => JSON.parse(draftsJson) as Record<string, string>, [draftsJson]);

  // Search inside messages too (2+ letters), after a short pause in typing.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let alive = true;
    const id = setTimeout(() => {
      searchMessagesAction(q).then((list) => alive && setHits(list));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [query]);
  const messageHits = query.trim().length >= 2 ? hits : [];

  const when = (iso: string) => {
    const d = new Date(iso);
    const rel = relativeDay(iso);
    if (rel === "today") return format.dateTime(d, { hour: "numeric", minute: "2-digit" });
    if (rel === "yesterday") return t("yesterday");
    return format.dateTime(d, { day: "numeric", month: "short" });
  };

  const archivedCount = conversations.filter((c) => c.archived).length;
  const matches = (c: ConversationSummary, f: ChatFilter) =>
    f === "all" ||
    (f === "personal"
      ? c.kind === "dm"
      : c.kind === "group" || c.kind === "team" || c.kind === "announcement");
  const inView = conversations.filter((c) => (query.trim() ? true : c.archived === showArchived));
  const shown = inView
    .filter((c) => matches(c, filter))
    .filter((c) =>
      query.trim()
        ? conversationTitle(c, names).toLowerCase().includes(query.trim().toLowerCase())
        : true,
    )
    // "MV announcements" always stays on top, even before its first message.
    .sort((a, b) => Number(b.kind === "announcement") - Number(a.kind === "announcement"));
  const chatTitle = (id: string) => {
    const c = conversations.find((x) => x.id === id);
    return c ? conversationTitle(c, names) : "";
  };
  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      setMenuFor(null);
      await fn();
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSheet("person")}
          className="send-glow flex min-h-11 items-center justify-center gap-2 rounded-xl bg-wa-green px-3 font-semibold text-white"
        >
          <MessageCirclePlus className="size-5" aria-hidden /> {t("newChat")}
        </button>
        <button
          type="button"
          onClick={() => setSheet("group")}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 font-semibold hover:bg-sunken"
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

      {/* Premium segmented control (owner, 2026-12-03): three equal-width segments,
          replacing the old pill row. Colours are deliberately exact spec values (a
          distinct, neutral slate/blue palette), not this app's own --ink/--focus
          tokens — kept as --seg-* custom properties in globals.css (light + dark) so
          they stay swappable without touching this markup. */}
      <div
        role="group"
        aria-label={t("filterChats")}
        className="grid grid-cols-3 gap-1 rounded-xl p-1"
        style={{ backgroundColor: "var(--seg-bg)" }}
      >
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className="min-h-9 rounded-lg px-2 text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 pointer-coarse:min-h-10"
            style={
              filter === f
                ? {
                    backgroundColor: "var(--seg-active-bg)",
                    color: "var(--seg-active-text)",
                    border: "1px solid var(--seg-active-border)",
                    boxShadow: "var(--seg-active-shadow)",
                    fontWeight: 600,
                  }
                : {
                    backgroundColor: "transparent",
                    color: "var(--seg-inactive-text)",
                    border: "1px solid transparent",
                    fontWeight: 500,
                  }
            }
          >
            {t(`filters.${f}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/messages/starred"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-sunken pointer-coarse:min-h-11"
        >
          <Star className="size-4" aria-hidden /> {t("starredTitle")}
        </Link>
        {(archivedCount > 0 || showArchived) && (
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-pressed={showArchived}
            className={cn(
              "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold pointer-coarse:min-h-11",
              showArchived
                ? "border-ink bg-ink/10 text-ink"
                : "border-line bg-surface hover:bg-sunken",
            )}
          >
            <Archive className="size-4" aria-hidden />
            {showArchived ? t("backToChats") : t("archivedCount", { count: archivedCount })}
          </button>
        )}
      </div>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {shown.length === 0 && (
          <li className="px-4 py-6 text-center text-muted">
            {query ? t("noChatsFound") : filter !== "all" ? t("noChatsInFilter") : t("noChats")}
          </li>
        )}
        {shown.map((c) => {
          const active = pathname === `/messages/${c.id}`;
          const title = conversationTitle(c, names);
          const mineLast = c.lastSenderId === meId;
          const read =
            mineLast && c.othersReadAt && c.lastMessageAt && c.othersReadAt >= c.lastMessageAt;
          const delivered =
            mineLast &&
            c.othersDeliveredAt &&
            c.lastMessageAt &&
            c.othersDeliveredAt >= c.lastMessageAt;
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
            : (c.lastBody && stripFormatting(c.lastBody)) ||
              filePart ||
              (c.lastMessageAt ? `🚫 ${t("deletedMessage")}` : "");
          const draft = !active ? drafts[c.id]?.trim() : "";
          const showsUnread = c.unread > 0 || c.markedUnread;
          const who =
            !event && !mineLast && c.kind !== "dm" && c.lastSenderId
              ? `${(names.people[c.lastSenderId] ?? "").split(" ")[0]}: `
              : "";
          // Removed (or left, or dropped by a team change): kept visible for 48 hours
          // (query-time window, server-side) so it doesn't just vanish, but read-only —
          // no unread badge, no options menu, no link into the chat (its messages are
          // already out of reach the instant membership ends).
          if (c.removed) {
            return (
              <li
                key={c.id}
                className="flex min-h-14 items-center gap-3 border-b border-line py-1.5 pr-4 pl-3 opacity-60 last:border-b-0"
              >
                <span className="shrink-0">
                  <ConversationAvatar
                    kind={c.kind}
                    photoUrl={c.photoFileId ? `/api/files/${c.photoFileId}` : null}
                    personId={c.kind === "dm" ? c.otherEmployeeId : null}
                    colorSeed={c.id}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="truncate font-semibold">{title}</span>
                  <span className="block truncate text-sm text-muted italic">
                    {c.removedBySomeone ? t("removedFromGroup") : t("noLongerMember")}
                  </span>
                </span>
              </li>
            );
          }
          const coloredRow = c.kind === "group" || c.kind === "team";
          return (
            <li key={c.id} className="group relative border-b border-line last:border-b-0">
              <Link
                href={`/messages/${c.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 items-center gap-3 py-1.5 pr-12 pl-3 hover:bg-sunken",
                  active && (coloredRow ? "chat-row-active-colored" : "chat-row-active"),
                )}
                style={
                  active && coloredRow
                    ? ({
                        "--row-accent": `var(--chat-sender-${seedColorIndex(c.id)})`,
                      } as CSSProperties)
                    : undefined
                }
              >
                <span className="relative inline-flex shrink-0">
                  <ConversationAvatar
                    kind={c.kind}
                    photoUrl={c.photoFileId ? `/api/files/${c.photoFileId}` : null}
                    personId={c.kind === "dm" ? c.otherEmployeeId : null}
                    colorSeed={c.id}
                  />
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
                          showsUnread ? "font-semibold text-wa-green" : "text-muted",
                        )}
                      >
                        {when(c.lastMessageAt)}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 text-sm text-muted">
                      {!draft &&
                        mineLast &&
                        (read ? (
                          <CheckCheck
                            className="size-4 shrink-0 text-tick-read"
                            aria-label={t("read")}
                          />
                        ) : delivered ? (
                          <CheckCheck className="size-4 shrink-0" aria-label={t("delivered")} />
                        ) : (
                          <Check className="size-4 shrink-0" aria-label={t("sent")} />
                        ))}
                      {draft ? (
                        <span className="truncate">
                          <span className="font-semibold text-wa-green">{t("draft")}</span>{" "}
                          {stripFormatting(draft)}
                        </span>
                      ) : (
                        <span className="truncate">
                          {text ? `${who}${text}` : t("noMessagesYet")}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {c.companyArchived && (
                        <Archive
                          className="size-3.5 text-haldi"
                          aria-label={t("companyArchived")}
                        />
                      )}
                      {c.muted && (
                        <BellOff className="size-3.5 text-muted" aria-label={t("muted")} />
                      )}
                      {c.pinned && <Pin className="size-3.5 text-muted" aria-label={t("pinned")} />}
                      {c.markedUnread && c.unread === 0 && (
                        <span
                          className="inline-block size-3 rounded-full bg-wa-green"
                          role="img"
                          aria-label={t("markedUnread")}
                        />
                      )}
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
                onClick={() => setMenuFor(menuFor === c.id ? null : c.id)}
                aria-expanded={menuFor === c.id}
                className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted opacity-60 hover:bg-sunken hover:opacity-100 focus-visible:opacity-100"
                aria-label={t("chatOptions", { name: title })}
              >
                <MoreVertical className="size-4" aria-hidden />
              </button>
              {menuFor === c.id && (
                <div
                  role="menu"
                  className="flex flex-wrap gap-1.5 border-t border-line bg-sunken/60 px-3 py-2"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItem}
                    onClick={() => act(() => setPinnedAction(c.id, !c.pinned))}
                  >
                    {c.pinned ? (
                      <PinOff className="size-4" aria-hidden />
                    ) : (
                      <Pin className="size-4" aria-hidden />
                    )}
                    {c.pinned ? t("unpin") : t("pin")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItem}
                    onClick={() => act(() => setMarkedUnreadAction(c.id, !showsUnread))}
                  >
                    {showsUnread ? (
                      <CheckCheck className="size-4" aria-hidden />
                    ) : (
                      <CircleDot className="size-4" aria-hidden />
                    )}
                    {showsUnread ? t("markRead") : t("markUnread")}
                  </button>
                  {c.muted ? (
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItem}
                      onClick={() => act(() => setMutedAction(c.id, null))}
                    >
                      <Bell className="size-4" aria-hidden /> {t("unmute")}
                    </button>
                  ) : (
                    (["8h", "week", "always"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="menuitem"
                        className={menuItem}
                        onClick={() => act(() => setMutedAction(c.id, m))}
                      >
                        <BellOff className="size-4" aria-hidden /> {t(`mute.${m}`)}
                      </button>
                    ))
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItem}
                    onClick={() => {
                      setMenuFor(null);
                      setThemeOpen(true);
                    }}
                  >
                    <Palette className="size-4" aria-hidden /> {t("skins.pick")}
                  </button>
                  {/* Announcements always stay in the list: no archive / delete. */}
                  {(c.kind !== "announcement" || c.archived) && (
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItem}
                      onClick={() => act(() => setArchivedAction(c.id, !c.archived))}
                    >
                      <Archive className="size-4" aria-hidden />{" "}
                      {c.archived ? t("unarchive") : t("archive")}
                    </button>
                  )}
                  {c.archived && c.kind !== "announcement" && (
                    <button
                      type="button"
                      role="menuitem"
                      className={cn(menuItem, "text-red")}
                      onClick={() => {
                        if (
                          window.confirm(
                            t("deleteChatConfirm", { name: conversationTitle(c, names) }),
                          )
                        ) {
                          act(() => deleteChatForMeAction(c.id));
                        }
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden /> {t("deleteChat")}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ChatThemeSheet
        open={themeOpen}
        onOpenChange={setThemeOpen}
        mine={mySkin}
        company={companySkin}
      />

      {messageHits.length > 0 && (
        <section className="glass overflow-hidden rounded-2xl border border-line">
          <h2 className="border-b border-line px-4 py-2 text-sm font-semibold text-muted">
            {t("messagesFound", { count: messageHits.length })}
          </h2>
          <ul className="divide-y divide-line">
            {messageHits.map((h) => (
              <li key={h.id}>
                <Link
                  href={`/messages/${h.conversationId}#msg-${h.id}`}
                  className="flex flex-col px-4 py-2 hover:bg-sunken"
                >
                  <span className="text-xs text-muted">
                    {chatTitle(h.conversationId)} ·{" "}
                    {h.senderId === meId ? t("you") : (names.people[h.senderId ?? ""] ?? "")} ·{" "}
                    {when(h.createdAt)}
                  </span>
                  <span className="line-clamp-2 text-sm">{h.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sheet && <NewChatSheet mode={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
