"use client";

import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BarChart3,
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  Copy,
  Forward,
  Mic,
  Paperclip,
  Phone,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  SmilePlus,
  Square,
  Star,
  Trash2,
  Upload,
  X,
  ArrowDown,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
} from "react";
import { toast } from "sonner";
import {
  editMessageAction,
  deleteForEveryoneAction,
  hideForMeAction,
  pinChatMessageAction,
  markDeliveredAction,
  markReadAction,
  prepareUploadAction,
  sendMessageAction,
  toggleReactionAction,
  toggleStarAction,
  loadOlderMessagesAction,
  votePollAction,
  loadQuotedMessagesAction,
} from "@/app/(app)/messages/actions";
import dynamic from "next/dynamic";
import { AnnouncementWelcome } from "./announcement-welcome";
import { ConversationAvatar, seedColorIndex } from "./conversation-avatar";
import { EmptyChatState } from "./empty-chat-state";
import { CreatePollSheet, ForwardSheet, MessageInfoSheet, MessageMoreMenu } from "./chat-extras";
import { LinkPreviewCard } from "./link-preview-card";
import { PollMessage } from "./poll-message";
import { formatStatsAsText, StatsMessage } from "./stats-message";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { AudioPlayer } from "@/components/audio-player";
import {
  MAX_FILE_BYTES,
  baseMime,
  fileKind,
  fileTypeLabel,
  humanSize,
  isAllowedMime,
  pickRecordingType,
  recordingExt,
} from "@/lib/chat-files";
import {
  dropEchoedTemps,
  groupPhotoRuns,
  hasGap,
  hasNewFromOthers,
  mergeMessages,
  messageTickState,
  sortMessages,
} from "@/lib/chat-merge";
import { relativeDay } from "@/lib/dates";
import { DRAFT_EVENT, DRAFT_PREFIX } from "@/lib/chat-draft";
import { formatSegments, stripFormatting, type FormatSegment } from "@/lib/chat-format";
import { EMOJI_GROUPS, QUICK_REACTIONS } from "@/lib/emoji";
import { CenterPopup } from "@/components/ui/center-popup";
import { FileTypeIcon } from "@/components/ui/file-type-icon";
import { parseSystemEvent, systemEventText } from "@/lib/system-event";
import { isUserIdle } from "@/lib/user-activity";
import { openFileInNewTab } from "@/lib/open-file";
import type { StatsTemplate } from "@/lib/stats";
import { ChatPhoto } from "@/components/ui/chat-photo";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { MAX_RECORDING_SECONDS } from "@/lib/notes";
import { shrinkImage } from "@/lib/shrink-image";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { uploadPrepared } from "@/lib/upload";
import { shortenBody } from "@/lib/long-message";
import { photoGridOf, useMyChatPhoto, type ChatSkin, type ChatTheme } from "@/lib/chat-skin";
import { ChatSkinPicker } from "./chat-skin-picker";
import { cn } from "@/lib/utils";
import type { ChatFile, ChatMessage, QuotedMessage, Reaction } from "@/server/message-queries";
import { useOnline } from "./presence-provider";

// Submit Stats (and the stats validation code it needs) loads only when someone opens it.
const SubmitStatsSheet = dynamic(
  () => import("./submit-stats-sheet").then((m) => m.SubmitStatsSheet),
  { ssr: false },
);

/** Formatted message text (*bold* _italic_ ~strike~ ```mono```); `leaf` draws plain text. */
function renderSegments(
  segs: FormatSegment[],
  leaf: (text: string, key: string) => ReactNode,
  prefix = "",
): ReactNode[] {
  return segs.map((seg, i) => {
    const key = `${prefix}${i}`;
    if (typeof seg === "string") return <Fragment key={key}>{leaf(seg, key)}</Fragment>;
    if (seg.style === "mono")
      return (
        <code
          key={key}
          className="rounded bg-black/5 px-1 font-mono text-[0.92em] dark:bg-white/10"
        >
          {seg.children.join("")}
        </code>
      );
    const inner = renderSegments(seg.children, leaf, `${key}.`);
    if (seg.style === "bold")
      return (
        <strong key={key} className="font-bold">
          {inner}
        </strong>
      );
    if (seg.style === "italic") return <em key={key}>{inner}</em>;
    return <s key={key}>{inner}</s>;
  });
}

/** A message from another chat, shaped like one of this chat's own so it can be
 *  quoted with the same code. */
function quoteToMessage(q: QuotedMessage): ChatMessage {
  return {
    id: q.id,
    senderId: q.senderId,
    body: q.body,
    kind: q.kind,
    createdAt: q.createdAt,
    replyTo: null,
    mentions: [],
    reactions: [],
    deleted: q.deleted,
    file: q.file,
  };
}

type Props = {
  /** "Reply privately" from a group: open this personal chat with that group
   *  message already quoted above the typing box, like WhatsApp. */
  privateReply?: QuotedMessage | null;
  conversationId: string;
  kind: "dm" | "group" | "team" | "announcement" | "assistant";
  title: string;
  subtitle: string;
  /** Direct messages: the other person, for online / last seen. */
  otherId: string | null;
  otherLastSeen: string | null;
  initialMessages: ChatMessage[];
  /** There are older messages than the first page. */
  initialHasOlder?: boolean;
  /** The first page could not be read (shown instead of an empty chat). */
  loadFailed?: boolean;
  /** When each member last read the chat (for ✓✓). */
  initialReadAt: Record<string, string | null>;
  /** When each member's own client last received the chat, live (for the grey ✓✓). */
  initialDeliveredAt: Record<string, string | null>;
  members: { id: string; name: string }[];
  canPost: boolean;
  /** Group photo (a chat file), if any. */
  photoFileId?: string | null;
  /** Members the blue ✓✓ doesn't wait for (Super Admins in every group). */
  tickObserverIds?: string[];
  /** This chat's own "Submit Stats" entry (a team I may submit for, or a choice of
   * several, below). */
  canSubmitStats?: boolean;
  /** The chat's own fixed team's current reporting template (a team chat), or `null`
   * when its HOD hasn't set one up, or when this chat isn't tied to one team. */
  statsTemplates?: StatsTemplate[];
  /** The chat's own fixed team's name, for the submit form's read-only department line
   * — "" when this chat isn't tied to one team (see statsTeamChoices instead). */
  statsTeamName?: string;
  /** Teams I may submit stats for, when this chat isn't tied to one (a custom group,
   * "All HODs") — empty for a team's own chat, which always uses its own team. */
  statsTeamChoices?: { id: string; name: string }[];
  /** The company's chat theme (set by the Super Admin, app_settings "chat_theme"). */
  chatTheme: ChatTheme;
  /** The Super Admin: the theme button also changes the theme for everyone. */
  canSetChatTheme?: boolean;
  /** "Only admins can send messages" is on in this group. */
  adminsOnly?: boolean;
  /** The message pinned at the top of this chat, if any. */
  pinnedMessage?: QuotedMessage | null;
  /** One-to-one chat: the other person's phone number, for the Call button. */
  callNumber?: string | null;
};

type DbMessage = {
  id: string;
  sender_id: string | null;
  body: string;
  kind: string;
  created_at: string;
  reply_to: string | null;
  mentions: string[] | null;
  file_id: string | null;
  deleted_at?: string | null;
};

function applyReaction(reactions: Reaction[], emoji: string, who: string, on: boolean): Reaction[] {
  const list = reactions.some((r) => r.emoji === emoji)
    ? reactions
    : [...reactions, { emoji, by: [] as string[] }];
  return list
    .map((r) => {
      if (r.emoji !== emoji) return r;
      const rest = r.by.filter((x) => x !== who);
      return { emoji, by: on ? [...rest, who] : rest };
    })
    .filter((r) => r.by.length > 0);
}

/** How a message looks after "Delete for everyone". */
const asDeleted = (m: ChatMessage): ChatMessage => ({
  ...m,
  body: "",
  file: null,
  mentions: [],
  reactions: [],
  edited: false,
  starred: false,
  forwarded: false,
  deleted: true,
});

/** At most this many photos / PDFs wait to be sent at once (owner, 2026-12-19: 25–30). */
const MAX_OUTBOX = 30;
/** An open chat fetches its newest messages this often while its live link is down. */
const CHAT_POLL_MS = 1_000;
/** …this often while the live link is up (live updates already show new messages). */
const CHAT_POLL_LIVE_MS = 10_000;
/** …and this often when nobody has touched the app for 5 minutes. */
const CHAT_POLL_IDLE_MS = 30_000;
/** Messages the check for new ones brings (/api/chats/<id>/latest). */
const LATEST_PAGE = 30;
/** Redraw the chat list / unread badge after "read" at most this often. */
const LIST_REFRESH_MS = 15_000;

/** A reserved "@all" mention offered in the picker alongside real people — tags every
 * current member of the chat at once (like WhatsApp's "@all"). Its id can never
 * collide with a real employee uuid. */
const ALL_MENTION = { id: "__all__", name: "all" };

/** Files on the clipboard or in a drop; pasted screenshots get a readable name. */
function filesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return [...data.files].map((f, i) =>
    f.name && f.name !== "image.png"
      ? f
      : new File([f], `photo-${stamp}${i ? `-${i + 1}` : ""}.${f.type.split("/")[1] || "png"}`, {
          type: f.type,
        }),
  );
}

const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SENDER_COLORS = 6;
/** Same sender, same colour, every time — a small fixed palette (--chat-sender-1..6 in
    globals.css), picked deterministically from the sender's own id. */
function senderColorVar(senderId: string): string {
  let h = 0;
  for (let i = 0; i < senderId.length; i++) h = (h * 31 + senderId.charCodeAt(i)) | 0;
  return `var(--chat-sender-${(Math.abs(h) % SENDER_COLORS) + 1})`;
}
const fileUrl = (f: ChatFile, download = false) =>
  `/api/files/${f.id}${download ? "?download=1" : ""}`;

/** The first web link in a message's text, for a small preview card underneath it. */
function firstUrl(body: string): string | null {
  return body.match(/https?:\/\/[^\s<>"]+/)?.[0] ?? null;
}

/** Server copy merged in: my own echoes replace their sending copy; hidden stay hidden. */
function mergeServerCopy(
  list: ChatMessage[],
  incoming: ChatMessage[],
  meId: string,
  hidden: Set<string>,
  /** Messages I just changed (star, reaction, edit, delete): keep my copy for now. */
  keep: Set<string> = new Set(),
): ChatMessage[] {
  const fresh = keep.size ? incoming.filter((m) => !keep.has(m.id)) : incoming;
  return mergeMessages(dropEchoedTemps(list, fresh, meId), fresh).filter((m) => !hidden.has(m.id));
}

/** How long my own change wins over a copy fetched before the server saved it. */
const MY_CHANGE_WINS_MS = 3_000;

/** Notes that I just changed a message here (called from taps, never while drawing). */
function noteMyChange(changes: Map<string, number>, id: string) {
  changes.set(id, Date.now());
}

/** Web links in a message (http/https), captured so split() keeps them. */
const LINK_PATTERN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g;

/**
 * Removes this chat's alerts from the phone / computer notification list as soon as
 * the chat is read here (owner, 2026-12-18: "when viewed should go instantly").
 */
function clearChatAlerts(conversationId: string) {
  if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
  void navigator.serviceWorker
    .getRegistration()
    .then((reg) => reg?.getNotifications())
    .then((list) => {
      for (const n of list ?? []) {
        if (n.tag === `chat-${conversationId}` || n.tag.startsWith(`chat-${conversationId}-`))
          n.close();
      }
    })
    .catch(() => undefined);
}

/**
 * Marks the open chat read. Redrawing the chat list and unread badge is heavy, so it is
 * asked for at most every LIST_REFRESH_MS (busy groups used to redraw on every message).
 */
function markReadNow(conversationId: string, lastListRefresh: { current: number }) {
  clearChatAlerts(conversationId);
  const now = Date.now();
  const refreshList = now - lastListRefresh.current >= LIST_REFRESH_MS;
  if (refreshList) lastListRefresh.current = now;
  void markReadAction(conversationId, refreshList);
}

/**
 * A run of 3+ consecutive system events (added/removed/renamed/made admin…), on one
 * day, folded into "N group activity updates" until tapped open. Collapsed by
 * default; expanding shows every original line with its own original timestamp,
 * exactly as it would have shown uncollapsed — this only changes how they're drawn.
 */
function SystemActivityGroup({
  messages,
  meId,
  nameOf,
}: {
  messages: ChatMessage[];
  meId: string;
  nameOf: (id: string | null) => string;
}) {
  const t = useTranslations("messages");
  const tg = useTranslations("groups");
  const [open, setOpen] = useState(false);
  const who = (id: string | null) => (id === meId ? t("you") : nameOf(id));

  if (!open) {
    return (
      <li className="my-1 flex justify-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-full bg-surface/90 px-3 py-1 text-xs font-semibold text-muted shadow-xs hover:bg-sunken"
        >
          {t("groupActivityUpdates", { count: messages.length })}
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
      </li>
    );
  }
  return (
    <li className="my-1 flex flex-col items-center gap-1">
      {messages.map((m) => {
        const event = parseSystemEvent(m.body);
        if (!event) return null;
        return (
          <p
            key={m.id}
            id={`msg-${m.id}`}
            className="max-w-[85%] rounded-lg bg-surface/90 px-3 py-1 text-center text-xs text-muted shadow-xs"
          >
            {systemEventText(event, who, (key, values) => tg(key as "sys.created", values))}
          </p>
        );
      })}
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted hover:bg-sunken"
      >
        <ChevronDown className="size-3.5 rotate-180" aria-hidden />
        {t("collapseActivity")}
      </button>
    </li>
  );
}

/**
 * 2+ photos sent in the same batch, tiled into one grid instead of stacking as
 * separate bubbles — a photo sent together is still its own message underneath (no
 * schema change), so tapping one opens just that photo; reactions, replies and the
 * per-message toolbar are reached from there, not from the grid itself.
 */
function PhotoGroup({
  messages,
  mine,
  showName,
  avatarColumn,
  firstOfRun,
  dayLabel,
  nameOf,
  time,
  tickState,
  onOpen,
  pinned = false,
  onPin,
  renderCaption,
  skin,
}: {
  messages: ChatMessage[];
  mine: boolean;
  showName: boolean;
  /** Group chat, someone else's photos: keep the same picture column text messages
   *  have, so photos and text from one person line up on the same left edge. */
  avatarColumn: boolean;
  firstOfRun: boolean;
  /** "Today" / "Friday, December 11" when this photo group starts a new day. */
  dayLabel: string | null;
  nameOf: (id: string | null) => string;
  time: (iso: string) => string;
  tickState: (m: ChatMessage) => "read" | "delivered" | "sent" | "none";
  onOpen: (file: ChatFile) => void;
  /** One of these photos is the chat's pinned message. */
  pinned?: boolean;
  /** Pin the whole bundle (its first photo) at the top of the chat, or unpin it. */
  onPin?: () => void;
  /** Draws the caption with clickable links, formatting and @mentions. */
  renderCaption?: (m: ChatMessage) => ReactNode;
  /** The chosen chat theme: decides how the album is laid out. */
  skin: ChatSkin;
}) {
  const t = useTranslations("messages");
  const lead = messages[0]!;
  const last = messages[messages.length - 1]!;
  const caption = lead.body.trim();
  const grid = photoGridOf(skin);
  // 2 or 4 photos look tidier 2-across, even in a 3-across theme.
  const cols: 2 | 3 = grid.cols === 2 || messages.length === 2 || messages.length === 4 ? 2 : 3;
  const shown = messages.slice(0, grid.shown);
  const extra = messages.length - shown.length;
  const tick = mine ? tickState(last) : "none";
  const metaInner = (
    <>
      {time(last.createdAt)}
      {tick === "read" ? (
        <CheckCheck className="size-4 text-tick-read opacity-100" aria-label={t("read")} />
      ) : tick === "delivered" ? (
        <CheckCheck className="size-4" aria-label={t("delivered")} />
      ) : tick === "sent" ? (
        <Check className="size-4" aria-label={t("sent")} />
      ) : null}
    </>
  );
  return (
    <li
      id={`msg-${lead.id}`}
      data-msg-ids={messages.map((m) => m.id).join(" ")}
      className={cn("group/photos flex scroll-mt-4 flex-col", firstOfRun ? "mt-3" : "mt-1")}
    >
      {dayLabel && (
        <p className="cs-pill my-2 self-center rounded-full border border-line/60 px-3 py-1 text-xs font-medium text-muted shadow-xs">
          {dayLabel}
        </p>
      )}
      <div className={cn("flex items-end justify-start gap-2", mine && "flex-row-reverse")}>
        {avatarColumn && (
          <div className="w-7 shrink-0 self-end">
            {showName && <ConversationAvatar kind="dm" personId={lead.senderId} size={28} />}
          </div>
        )}
        <div
          className={cn(
            "flex max-w-[85%] flex-col md:max-w-[75%] lg:max-w-[65%]",
            mine ? "items-end" : "items-start",
          )}
        >
          {pinned && (
            <span className="mb-0.5 inline-flex items-center gap-1 px-1 text-[11px] font-semibold text-wa-green">
              <Pin className="size-3" aria-hidden /> {t("pinnedMessage")}
            </span>
          )}
          {showName && (
            <span
              className="mb-1 block px-1 text-xs font-semibold"
              style={{ color: senderColorVar(lead.senderId ?? "") }}
            >
              {nameOf(lead.senderId)}
            </span>
          )}
          {/* Photos sent together, laid out like the chosen theme: a 3-across grid of
              frameless tiles ("soft", Instagram), or WhatsApp / Telegram's 2 × 2 album in
              the bubble. Whatever is past the grid shows as "+N" on the last tile. */}
          <div data-side={mine ? "mine" : "other"} className="cs-photo-msg flex flex-col gap-1">
            <div
              className={cn(
                cols === 3
                  ? "relative grid grid-cols-[repeat(3,var(--tile))] gap-1.5 [--tile:6.5rem] sm:[--tile:8rem] lg:[--tile:9rem]"
                  : "relative grid grid-cols-[repeat(2,var(--tile))] gap-0.5 [--tile:7.5rem] sm:[--tile:8.5rem] lg:[--tile:9.5rem]",
              )}
            >
              {shown.map((m, idx) => {
                const isLastTile = idx === shown.length - 1 && extra > 0;
                // An odd last photo in a 2-across album fills its whole row.
                const wide = cols === 2 && shown.length % 2 === 1 && idx === shown.length - 1;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => m.file && onOpen(m.file)}
                    className={cn(
                      "cs-photo relative block w-full",
                      wide ? "col-span-2 aspect-[2/1]" : "aspect-square",
                    )}
                  >
                    {m.file && (
                      <ChatPhoto
                        src={fileUrl(m.file)}
                        alt={m.file.name}
                        className="size-full object-cover"
                      />
                    )}
                    {isLastTile && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xl font-semibold text-white">
                        +{extra}
                      </span>
                    )}
                  </button>
                );
              })}
              {!caption && (
                <span className="absolute right-2 bottom-2 flex items-center gap-0.5 rounded-full bg-black/45 px-2 py-0.5 text-[11px] whitespace-nowrap text-white">
                  {metaInner}
                </span>
              )}
            </div>
            {caption && (
              <div
                data-side={mine ? "mine" : "other"}
                className="cs-bubble cs-caption relative w-full"
              >
                <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
                  {renderCaption ? renderCaption(lead) : caption}
                  <span
                    className="invisible ml-2 inline-flex items-center gap-0.5 align-middle text-[11px] whitespace-nowrap"
                    aria-hidden
                  >
                    {metaInner}
                  </span>
                </span>
                <span className="cs-meta absolute flex items-center gap-0.5 text-[11px] whitespace-nowrap opacity-70">
                  {metaInner}
                </span>
              </div>
            )}
          </div>
        </div>
        {onPin && (
          <button
            type="button"
            onClick={onPin}
            aria-label={pinned ? t("unpinMessage") : t("pinMessage")}
            title={pinned ? t("unpinMessage") : t("pinMessage")}
            className="flex size-9 shrink-0 items-center justify-center self-center rounded-full border border-line bg-surface text-muted opacity-0 shadow-xs transition-opacity group-hover/photos:opacity-100 hover:bg-sunken focus-visible:opacity-100 pointer-coarse:opacity-100"
          >
            {pinned ? (
              <PinOff className="size-4" aria-hidden />
            ) : (
              <Pin className="size-4" aria-hidden />
            )}
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * One chat, WhatsApp style: green bubbles for mine, time and ✓ / ✓✓ inside the bubble
 * (blue when everyone has read it), photos / PDFs / voice notes, online / last seen /
 * typing… Messages, reactions and read ticks arrive live (Supabase Realtime + RLS).
 */
export function ChatView({
  privateReply = null,
  conversationId,
  kind,
  title,
  subtitle,
  otherId,
  otherLastSeen,
  initialMessages,
  initialHasOlder = false,
  loadFailed = false,
  initialReadAt,
  initialDeliveredAt,
  members,
  canPost,
  photoFileId = null,
  tickObserverIds = [],
  canSubmitStats = false,
  statsTemplates = [],
  statsTeamName = "",
  statsTeamChoices = [],
  chatTheme,
  canSetChatTheme = false,
  adminsOnly = false,
  pinnedMessage = null,
  callNumber = null,
}: Props) {
  const t = useTranslations("messages");
  const tg = useTranslations("groups");
  const te = useTranslations("errors");
  const ts = useTranslations("stats");
  const format = useFormatter();
  const router = useRouter();
  const { names, meId, openNewTask } = useTaskSheet();
  const online = useOnline();
  const [messages, setMessages] = useState(initialMessages);
  /** "Delete for me" on this screen: a fetch that started before must not bring it back. */
  const hiddenIds = useRef(new Set<string>());
  /** When the chat list / unread badge was last redrawn after "read" (see markReadNow). */
  const lastListRefresh = useRef(0);
  /** Message id → when I last changed it here (so an older fetched copy can't undo it). */
  const myChanges = useRef(new Map<string, number>());
  /** Server copy merged in (see mergeServerCopy). */
  const mergeIn = (list: ChatMessage[], incoming: ChatMessage[]) =>
    mergeServerCopy(list, incoming, meId, hiddenIds.current);
  // A fresh copy from the server (after the phone wakes up, live refresh…) is merged
  // into the open chat, so messages that arrived meanwhile appear without leaving it.
  const [serverCopy, setServerCopy] = useState(initialMessages);
  // Long messages show their start and a "Read more" button (owner, 2026-12-18).
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  if (serverCopy !== initialMessages) {
    setServerCopy(initialMessages);
    setMessages((list) => mergeIn(list, initialMessages));
  }
  const [hasOlder, setHasOlder] = useState(initialHasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [readAt, setReadAt] = useState(initialReadAt);
  const [deliveredAt, setDeliveredAt] = useState(initialDeliveredAt);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(() =>
    privateReply ? quoteToMessage(privateReply) : null,
  );
  /** Quoted messages from other chats (a private reply to a group message), by id. */
  const [quotes, setQuotes] = useState<Record<string, QuotedMessage>>(() =>
    privateReply ? { [privateReply.id]: privateReply } : {},
  );
  const askedQuotes = useRef(new Set<string>(privateReply ? [privateReply.id] : []));
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [reactFor, setReactFor] = useState<string | null>(null);
  /** The full emoji list for this message ("+" after the five quick ones). */
  const [emojiFor, setEmojiFor] = useState<ChatMessage | null>(null);
  /** The message pinned at the top of the chat (kept in step with the page). */
  const [pinned, setPinned] = useState<ChatMessage | null>(() =>
    pinnedMessage ? quoteToMessage(pinnedMessage) : null,
  );
  const [seenPinned, setSeenPinned] = useState(pinnedMessage);
  if (seenPinned !== pinnedMessage) {
    setSeenPinned(pinnedMessage);
    setPinned(pinnedMessage ? quoteToMessage(pinnedMessage) : null);
  }
  /** Swipe right on a message (phones) to reply, like WhatsApp. */
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null);
  /** Is the reader at the newest message? If not, new ones don't pull them down. */
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  /** New messages that came while the reader was scrolled up (the "↓ 3" button). */
  const [newBelow, setNewBelow] = useState(0);
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState<string[] | null>(null);
  const [infoFor, setInfoFor] = useState<ChatMessage | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  /** Every photo in the open chat, oldest first — so the lightbox can step left/right
      through all of them, like WhatsApp's own viewer, not just the ones tapped
      together as a group. */
  const allPhotos = useMemo(
    () =>
      messages
        .filter((m) => !m.deleted && m.file !== null && fileKind(m.file.mime) === "image")
        .map((m) => ({
          fileId: m.file!.id,
          messageId: m.id,
          src: fileUrl(m.file!),
          alt: m.file!.name,
          downloadHref: fileUrl(m.file!, true),
          senderId: m.senderId,
          createdAt: m.createdAt,
          caption: m.body.trim(),
        })),
    [messages],
  );
  const openPhoto = (fileId: string) => {
    const i = allPhotos.findIndex((p) => p.fileId === fileId);
    if (i !== -1) setLightboxIndex(i);
  };
  /** Picking several messages at once (forward / star / delete together). */
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [creatingStats, setCreatingStats] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  /** The floating per-message toolbar, shown by a mobile long-press (desktop uses :hover). */
  const [longPressId, setLongPressId] = useState<string | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Switching the open conversation doesn't remount this component (same position
  // in the tree, just new props from the route's new page) — any per-message menu
  // left open from the previous chat has to be closed by hand.
  const [seenConversationId, setSeenConversationId] = useState(conversationId);
  if (seenConversationId !== conversationId) {
    setSeenConversationId(conversationId);
    setReactFor(null);
    setMoreFor(null);
    setLongPressId(null);
  }
  /** The composer's "+" menu (attach a file, create a poll). */
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  /** The composer only scrolls once it has actually grown to its max height. */
  const [composerAtMax, setComposerAtMax] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // Photos / PDFs waiting to be sent (picked, pasted or dropped), shown above the box.
  const [outbox, setOutbox] = useState<
    { id: number; file: File; preview: string | null; caption: string }[]
  >([]);
  const outboxSeq = useRef(0);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [recording, setRecording] = useState<{ started: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sendOnStop = useRef(false);
  const tempSeq = useRef(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const typingChannel = useRef<ReturnType<
    ReturnType<typeof createBrowserSupabase>["channel"]
  > | null>(null);
  const lastTypingSent = useRef(0);
  /** Is this chat's live link to Supabase connected? Decides how often to check. */
  const liveUp = useRef(false);
  /** When the newest messages were last fetched (0 = fetch at the next tick). */
  const lastPoll = useRef(0);

  const nameOf = (id: string | null) => (id ? (names.people[id] ?? "—") : t("system"));

  // "Unread messages" line: where new messages started when this chat was opened
  // (my last read time before opening), like WhatsApp. Fixed for this visit; it goes
  // away once I send something.
  const [firstUnread] = useState(() => {
    const since = initialReadAt[meId];
    if (!since) return null;
    const unread = initialMessages.filter(
      (m) => m.senderId !== meId && m.kind !== "system" && !m.deleted && m.createdAt > since,
    );
    return unread.length > 0 ? { id: unread[0]!.id, count: unread.length } : null;
  });
  const [showUnreadLine, setShowUnreadLine] = useState(true);
  /** WhatsApp's "Reply privately": open my personal chat with the sender, with this
   *  group message quoted above the typing box. */
  const replyPrivately = (senderId: string, messageId: string) => {
    router.push(`/messages/dm/${senderId}?replyTo=${messageId}`);
  };
  /** The group a quote came from ("Sales", "Stats"…), for "Niraj · Stats". */
  const chatNameOf = (q: QuotedMessage) =>
    (q.chatKind === "team" && q.chatTeamId ? names.teams[q.chatTeamId] : null) ?? q.chatTitle ?? "";
  /** The quoted message for a reply: from this chat if loaded, else from another chat. */
  const quoteFor = (id: string | null) => {
    if (!id) return { quoted: null, fromChat: null };
    const local = messages.find((x) => x.id === id);
    if (local) return { quoted: local, fromChat: null };
    const q = quotes[id];
    return q ? { quoted: quoteToMessage(q), fromChat: q } : { quoted: null, fromChat: null };
  };

  // The ?replyTo= that opened this chat has done its job — drop it from the address,
  // so a refresh doesn't quote the same group message again.
  useEffect(() => {
    if (privateReply && window.location.search.includes("replyTo=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [privateReply]);

  // A reply to a message that isn't in this chat's loaded list (a private reply to a
  // group message, or a very old one): fetch it once so the quote shows, not just
  // "older message". Read with my own access, so only what I may see.
  useEffect(() => {
    const here = new Set(messages.map((m) => m.id));
    const missing = [
      ...new Set(
        messages
          .map((m) => m.replyTo)
          .filter((id): id is string => !!id && !here.has(id) && !askedQuotes.current.has(id)),
      ),
    ];
    if (missing.length === 0) return;
    missing.forEach((id) => askedQuotes.current.add(id));
    void loadQuotedMessagesAction(missing)
      .then((list) => {
        if (list.length === 0) return;
        setQuotes((prev) => {
          const next = { ...prev };
          for (const q of list) next[q.id] = q;
          return next;
        });
      })
      .catch(() => {});
  }, [messages]);

  // Live: new messages, reactions, read ticks and "typing…".
  useEffect(() => {
    const supabase = createBrowserSupabase();
    const loadFile = async (id: string): Promise<ChatFile | null> => {
      const { data } = await supabase
        .from("files")
        .select("id, name, mime, size")
        .eq("id", id)
        .maybeSingle();
      return (data as ChatFile | null) ?? null;
    };
    const channel = supabase
      .channel(`chat:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const m = payload.new as DbMessage;
          // A pin or "only admins can send" changed: reload this chat's settings.
          if (m.kind === "system" && /^\{"e":"(pinned|adminsOnly)"/.test(m.body)) router.refresh();
          const file = m.file_id ? await loadFile(m.file_id) : null;
          if (hiddenIds.current.has(m.id)) return;
          setMessages((list) =>
            list.some((x) => x.id === m.id)
              ? list
              : sortMessages([
                  ...(m.sender_id === meId
                    ? dropEchoedTemps(
                        list,
                        [
                          {
                            id: m.id,
                            createdAt: m.created_at,
                            senderId: m.sender_id,
                            body: m.body,
                            replyTo: m.reply_to,
                          },
                        ],
                        meId,
                      )
                    : list),
                  {
                    id: m.id,
                    senderId: m.sender_id,
                    body: m.body,
                    kind: m.kind,
                    createdAt: m.created_at,
                    replyTo: m.reply_to,
                    mentions: m.mentions ?? [],
                    reactions: [],
                    file,
                  },
                ]),
          );
          if (m.sender_id) {
            const sender = m.sender_id;
            setTyping((map) =>
              Object.fromEntries(Object.entries(map).filter(([id]) => id !== sender)),
            );
          }
          if (m.sender_id !== meId) {
            // "Delivered": this open chat's own live connection genuinely just received
            // it — true regardless of whether the tab is visible right now (that only
            // ever gates "read", below), and never from presence or a timer.
            void markDeliveredAction(conversationId);
            if (document.visibilityState === "visible")
              markReadNow(conversationId, lastListRefresh);
            else unreadWhileHidden.current = true;
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions" },
        (payload) => {
          const r = (payload.new ?? {}) as {
            message_id?: string;
            employee_id?: string;
            emoji?: string;
            removed_at?: string | null;
          };
          if (!r.message_id || !r.employee_id || !r.emoji) return;
          setMessages((list) =>
            list.map((m) =>
              m.id === r.message_id
                ? {
                    ...m,
                    reactions: applyReaction(m.reactions, r.emoji!, r.employee_id!, !r.removed_at),
                  }
                : m,
            ),
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_members",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const r = payload.new as {
            employee_id: string;
            last_read_at: string | null;
            delivered_up_to_at: string | null;
          };
          setReadAt((map) => ({ ...map, [r.employee_id]: r.last_read_at }));
          setDeliveredAt((map) => ({ ...map, [r.employee_id]: r.delivered_up_to_at }));
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          // "Delete for everyone" by its sender.
          const m = payload.new as DbMessage;
          if (!m.deleted_at) return;
          setMessages((list) => list.map((x) => (x.id === m.id ? asDeleted(x) : x)));
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_edits" },
        (payload) => {
          const e = payload.new as { message_id: string; body: string };
          setMessages((list) =>
            list.map((m) => (m.id === e.message_id ? { ...m, body: e.body, edited: true } : m)),
          );
        },
      )
      .on(
        "postgres_changes",
        // poll_votes has no conversation_id to filter by here, so this fires for every
        // open chat's channel on any vote anywhere — harmless: it only asks the next
        // poll tick to run right away (see lastPoll below), and that tick's own fetch
        // is scoped to this conversation and RLS as usual.
        { event: "*", schema: "public", table: "poll_votes" },
        () => {
          lastPoll.current = 0;
        },
      )
      .subscribe((status) => {
        const up = status === "SUBSCRIBED";
        // Just (re)connected: fetch once at once, in case something came while it was down.
        if (up && !liveUp.current) lastPoll.current = 0;
        liveUp.current = up;
      });

    const typingCh = supabase
      .channel(`typing:${conversationId}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const by = (payload as { by?: string }).by;
        if (by && by !== meId) setTyping((map) => ({ ...map, [by]: Date.now() }));
      })
      .subscribe();
    typingChannel.current = typingCh;

    return () => {
      liveUp.current = false;
      void supabase.removeChannel(channel);
      void supabase.removeChannel(typingCh);
      typingChannel.current = null;
    };
  }, [conversationId, meId, router]);

  // Clock for "typing…", the recording timer and "edit within 1 hour": every
  // second only while someone types or a voice note records, else once a minute.
  const fastClock = recording !== null || Object.values(typing).some((at) => now - at < 4000);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), fastClock ? 1000 : 60_000);
    return () => clearInterval(id);
  }, [fastClock]);

  // Voice notes stop and send by themselves at 30 minutes.
  useEffect(() => {
    if (!recording) return;
    const id = setTimeout(
      () => {
        sendOnStop.current = true;
        recorderRef.current?.stop();
        setRecording(null);
      },
      MAX_RECORDING_SECONDS * 1000 - (Date.now() - recording.started),
    );
    return () => clearTimeout(id);
  }, [recording]);

  // Leaving the chat mid-recording: stop (without sending), so the microphone turns off.
  useEffect(
    () => () => {
      sendOnStop.current = false;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    },
    [],
  );

  // Polling (owner, 2026-11-17: every 1 s; since 2026-12-01 only while the live link is
  // down — 10 s while it is up, 30 s when unattended): while the chat is on screen — and
  // at once when the app comes back to the screen — fetch the newest messages, so new
  // messages, edits and deletes show even if the live link dropped (phones sleeping,
  // weak network).
  const messagesRef = useRef(messages);
  /** A message came while the app was in the background: mark read when it is seen. */
  const unreadWhileHidden = useRef(false);
  useEffect(() => {
    messagesRef.current = messages;
  });
  useEffect(() => {
    let busy = false;
    const poll = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      lastPoll.current = Date.now();
      try {
        // A plain GET: it never makes Send, reactions or "read" wait behind it.
        const started = Date.now();
        const res = await fetch(`/api/chats/${conversationId}/latest`, { cache: "no-store" });
        if (!res.ok || res.redirected) return;
        const page = (await res.json()) as {
          messages: ChatMessage[];
          hasOlder: boolean;
          failed: boolean;
        };
        if (page.failed) return;
        // A star / reaction / edit / delete I made while this was on its way (or that the
        // server may not have saved yet) stays as I see it — no flicker back.
        const now = Date.now();
        const keep = new Set<string>();
        for (const [id, at] of myChanges.current) {
          if (at > started || now - at < MY_CHANGE_WINS_MS) keep.add(id);
          else myChanges.current.delete(id);
        }
        const fresh = hasNewFromOthers(messagesRef.current, page.messages, meId);
        if (hasGap(messagesRef.current, page.messages, LATEST_PAGE)) {
          // Away for long: show the newest page (+ anything still sending); "Load earlier"
          // fills in the rest instead of a hole in the middle.
          setMessages((list) =>
            mergeServerCopy(
              list.filter((m) => m.id.startsWith("tmp-")),
              page.messages,
              meId,
              hiddenIds.current,
            ),
          );
          setHasOlder(true);
        } else {
          setMessages((list) =>
            mergeServerCopy(list, page.messages, meId, hiddenIds.current, keep),
          );
        }
        if (fresh || unreadWhileHidden.current) {
          unreadWhileHidden.current = false;
          markReadNow(conversationId, lastListRefresh);
        }
      } catch {
        // Offline for a moment: the next poll tries again.
      } finally {
        busy = false;
      }
    };
    // Ticks every second, but only fetches when due: every 1 s while the live link is
    // down (owner's 2026-11-17 pace — the safety net is needed then), every 10 s while it
    // is up (live already shows new messages instantly), every 30 s when nobody has
    // touched the app for 5 minutes. Each fetch is a Worker request + 6 database reads.
    const tick = () => {
      const every = isUserIdle()
        ? CHAT_POLL_IDLE_MS
        : liveUp.current
          ? CHAT_POLL_LIVE_MS
          : CHAT_POLL_MS;
      if (Date.now() - lastPoll.current >= every) void poll();
    };
    const id = setInterval(tick, CHAT_POLL_MS);
    const onShow = () => void poll();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", onShow);
    };
  }, [conversationId, meId]);

  // Scroll down when a newer message arrives (not when older ones are loaded above) —
  // unless I scrolled up to read: then a "↓ N" button counts them instead, like
  // WhatsApp. On opening, an "Unread messages" line is shown first if there is one.
  const lastId = messages[messages.length - 1]?.id;
  const didFirstScroll = useRef(false);
  useEffect(() => {
    if (!lastId) return;
    if (!didFirstScroll.current) {
      didFirstScroll.current = true;
      const line = document.getElementById("unread-line");
      if (line) line.scrollIntoView({ block: "start" });
      else bottomRef.current?.scrollIntoView({ block: "end" });
      return;
    }
    const last = messagesRef.current[messagesRef.current.length - 1];
    if (atBottomRef.current || last?.senderId === meId) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    } else if (last && last.kind !== "system") {
      setNewBelow((n) => n + 1);
    }
  }, [lastId, meId]);

  function onListScroll() {
    const box = scrollRef.current;
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    if (near !== atBottomRef.current) {
      atBottomRef.current = near;
      setAtBottom(near);
    }
    if (near) setNewBelow(0);
  }

  function goToNewest() {
    bottomRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    setNewBelow(0);
  }

  /** Scroll to a message and mark it for a moment (search results, the pinned bar). */
  function flashMessage(id: string) {
    const el =
      document.getElementById(`msg-${id}`) ??
      document.querySelector<HTMLElement>(`[data-msg-ids~="${CSS.escape(id)}"]`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("bg-ink/15");
    setTimeout(() => el.classList.remove("bg-ink/15"), 2000);
    return true;
  }

  // Draft: what I half-typed stays when I switch chats (this device only).
  const draftKey = `${DRAFT_PREFIX}${conversationId}`;
  useEffect(() => {
    if (privateReply) return;
    const saved = window.localStorage.getItem(draftKey);
    if (!saved) return;
    // After the first paint, so the server-drawn page and the browser agree first.
    const id = requestAnimationFrame(() => setText((now) => now || saved));
    return () => cancelAnimationFrame(id);
  }, [draftKey, privateReply]);
  useEffect(() => {
    if (editing) return;
    const value = text.trim() ? text : "";
    const before = window.localStorage.getItem(draftKey) ?? "";
    if (value === before) return;
    if (value) window.localStorage.setItem(draftKey, value);
    else window.localStorage.removeItem(draftKey);
    window.dispatchEvent(new Event(DRAFT_EVENT));
  }, [text, editing, draftKey]);

  /** "Load earlier messages": the page before the oldest one, keeping the reader's place. */
  async function loadOlder() {
    const oldest = messages.find((m) => !m.id.startsWith("tmp-"));
    if (!oldest || loadingOlder) return;
    const box = scrollRef.current;
    const fromBottom = box ? box.scrollHeight - box.scrollTop : 0;
    setLoadingOlder(true);
    let page: Awaited<ReturnType<typeof loadOlderMessagesAction>>;
    try {
      page = await loadOlderMessagesAction(conversationId, oldest.createdAt);
    } catch {
      return void toast.error(te("generic")); // offline: the button works again next tap
    } finally {
      setLoadingOlder(false);
    }
    if (page.failed) return void toast.error(te("generic"));
    setHasOlder(page.hasOlder);
    setMessages((list) => mergeIn(list, page.messages));
    requestAnimationFrame(() => {
      if (box) box.scrollTop = box.scrollHeight - fromBottom;
    });
  }

  // Opened from Search or Starred: jump to that message and mark it for a moment.
  useEffect(() => {
    const target = window.location.hash.startsWith("#msg-") ? window.location.hash.slice(1) : null;
    if (!target) return;
    const id = setTimeout(() => {
      const el = document.getElementById(target);
      el?.scrollIntoView({ block: "center" });
      el?.classList.add("bg-ink/15");
      setTimeout(() => el?.classList.remove("bg-ink/15"), 2000);
    }, 300);
    return () => clearTimeout(id);
  }, []);

  const typingNow = Object.entries(typing)
    .filter(([, at]) => now - at < 4000)
    .map(([id]) => id);

  // --- header status ------------------------------------------------------------
  const status = (() => {
    if (typingNow.length > 0) {
      return kind === "dm"
        ? t("typing")
        : t("typingName", { name: nameOf(typingNow[0]!).split(" ")[0]! });
    }
    if (kind === "dm" && otherId) {
      if (online.has(otherId)) return t("online");
      if (otherLastSeen) {
        const d = new Date(otherLastSeen);
        const sameDay = d.toDateString() === new Date().toDateString();
        return t("lastSeen", {
          when: sameDay
            ? t("todayAt", { time: format.dateTime(d, { hour: "numeric", minute: "2-digit" }) })
            : format.dateTime(d, {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              }),
        });
      }
    }
    return subtitle;
  })();

  // A group/team chat's whole look — header wash, message bubbles, ticks/accent and
  // wallpaper tint — now picks up that same chat's own colour (the same deterministic
  // palette as its avatar, conversation-avatar.tsx's seedColorIndex), instead of one
  // flat teal shared by every group. DMs and the announcement channel keep their own
  // dedicated colour (Ocean Blue / teal) regardless, since those are a singular brand
  // identity, not "one of many groups" (owner: "improve the chat theme also and
  // overall look").
  // One theme for everyone (the Super Admin's pick); my own photo, if I set one, goes
  // behind my chats only.
  const skin = chatTheme.skin;
  const chatBg = chatTheme.bg;
  const myPhoto = useMyChatPhoto();
  const chatColorIndex =
    kind === "group" || kind === "team" ? seedColorIndex(conversationId) : null;
  const themeOverride: CSSProperties | undefined = chatColorIndex
    ? ({
        "--wa-green": `var(--chat-sender-${chatColorIndex})`,
      } as CSSProperties)
    : undefined;

  // --- read ticks ---------------------------------------------------------------
  const allOthers = Object.keys(readAt).filter((id) => id !== meId);
  const counted = allOthers.filter((id) => !tickObserverIds.includes(id));
  const others = counted.length > 0 ? counted : allOthers;
  const tickState = (m: ChatMessage) => messageTickState(m.createdAt, others, readAt, deliveredAt);

  // --- @mentions ----------------------------------------------------------------
  const suggestions =
    mentionQuery === null
      ? []
      : [
          ...(members.length > 1 && ALL_MENTION.name.startsWith(mentionQuery.toLowerCase())
            ? [ALL_MENTION]
            : []),
          ...members.filter((m) => m.name.toLowerCase().includes(mentionQuery.toLowerCase())),
        ].slice(0, 6);

  function onTextChange(value: string, caret: number) {
    setText(value);
    const match = /(^|\s)@([^\s@]{0,30})$/.exec(value.slice(0, caret));
    setMentionQuery(match && members.length > 0 ? (match[2] ?? "") : null);
    if (value && Date.now() - lastTypingSent.current > 2500) {
      lastTypingSent.current = Date.now();
      void typingChannel.current?.send({
        type: "broadcast",
        event: "typing",
        payload: { by: meId },
      });
    }
  }

  function pickMention(person: { id: string; name: string }) {
    const el = inputRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${person.name} `);
    setText(before + text.slice(caret));
    setPicked((list) => (list.some((p) => p.id === person.id) ? list : [...list, person]));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  }

  /** Real mentioned employee ids for a message body: everyone in the chat when "@all"
   * was picked and is still in the text, otherwise each individually picked person
   * still named in the text — same "picked AND still there" rule either way. */
  function resolveMentions(body: string): string[] {
    const stillThere = picked.filter((p) => body.includes(`@${p.name}`));
    if (stillThere.some((p) => p.id === ALL_MENTION.id)) return members.map((m) => m.id);
    return stillThere.map((p) => p.id);
  }

  // --- sending ------------------------------------------------------------------
  function addLocal(
    id: string,
    body: string,
    file: ChatFile | null,
    reply: ChatMessage | null,
    mentions: string[],
  ) {
    setMessages((list) =>
      list.some((x) => x.id === id)
        ? list
        : [
            ...list,
            {
              id,
              senderId: meId,
              body,
              kind: "text",
              createdAt: new Date().toISOString(),
              replyTo: reply?.id ?? null,
              mentions,
              reactions: [],
              file,
            },
          ],
    );
  }

  /**
   * The message shows at once with a 🕓 (like WhatsApp) and the box is cleared; when
   * the server answers it gets its real id and ✓. If it fails it stays, marked "Not
   * sent – tap to try again".
   */
  function send(event?: React.FormEvent) {
    event?.preventDefault();
    // Files are still going out: Enter must not send the caption a second time.
    if (uploading) return;
    if (!editing && outbox.length > 0) {
      void sendOutbox();
      return;
    }
    const body = text.trim();
    if (!body) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      setText("");
      noteMyChange(myChanges.current, target.id);
      setMessages((list) =>
        list.map((m) => (m.id === target.id ? { ...m, body, edited: true } : m)),
      );
      startTransition(async () => {
        const result = await editMessageAction(target.id, body);
        if (!result.ok) {
          setMessages((list) => list.map((m) => (m.id === target.id ? target : m)));
          toast.error(t("editTooLate"));
        }
      });
      return;
    }
    const mentions = resolveMentions(body);
    const reply = replyTo;
    setShowUnreadLine(false);
    setError(null);
    setText("");
    setReplyTo(null);
    setPicked([]);
    setMentionQuery(null);
    tempSeq.current += 1;
    deliver(`tmp-${tempSeq.current}`, body, reply, mentions);
  }

  function deliver(tempId: string, body: string, reply: ChatMessage | null, mentions: string[]) {
    setFailed((set) => {
      const next = new Set(set);
      next.delete(tempId);
      return next;
    });
    addLocal(tempId, body, null, reply, mentions);
    startTransition(async () => {
      const result = await sendMessageAction(conversationId, body, {
        replyTo: reply?.id ?? null,
        mentions,
      }).catch(() => ({ ok: false as const, error: "generic" as const }));
      if (result.ok && result.id) {
        const realId = result.id;
        setMessages((list) =>
          list.some((x) => x.id === realId)
            ? list.filter((x) => x.id !== tempId) // the live update got here first
            : list.map((x) => (x.id === tempId ? { ...x, id: realId } : x)),
        );
      } else {
        setFailed((set) => new Set(set).add(tempId));
        if (!result.ok) setError(te(`chat.${result.error}`));
      }
    });
  }

  /** Sends one file; true when it went out. clearBox: empty the box after (single sends). */
  async function sendFile(
    blob: Blob,
    name: string,
    caption: string = text.trim(),
    reply: ChatMessage | null = replyTo,
    clearBox = true,
    mentions: string[] = [],
  ): Promise<boolean> {
    const mime = baseMime(blob.type || "application/octet-stream");
    if (!isAllowedMime(mime)) {
      setError(t("fileType"));
      return false;
    }
    if (blob.size > MAX_FILE_BYTES) {
      setError(te("fileTooBig"));
      return false;
    }
    setError(null);
    setUploading(true);
    try {
      const prepared = await prepareUploadAction(conversationId, { name, mime, size: blob.size });
      if (!prepared.ok) {
        setError(
          prepared.error === "fileTooBig"
            ? te("fileTooBig")
            : prepared.error === "fileType"
              ? t("fileType")
              : te("generic"),
        );
        return false;
      }
      const { error: uploadError } = await uploadPrepared(prepared, blob, mime);
      if (uploadError) throw uploadError;
      const result = await sendMessageAction(conversationId, caption, {
        replyTo: reply?.id ?? null,
        mentions,
        file: { path: prepared.path, name, mime, size: blob.size },
      });
      if (!result.ok) throw new Error(result.error);
      if (clearBox) {
        setText("");
        setReplyTo(null);
      }
      // The live update brings the file details; until then show the message without them.
      return true;
    } catch {
      setError(te("generic"));
      return false;
    } finally {
      setUploading(false);
    }
  }

  /** Adds picked, pasted or dropped files to the "ready to send" strip (checked first). */
  function addFiles(files: File[]) {
    let problem: string | null = null;
    const ok = files.filter((f) => {
      if (!isAllowedMime(baseMime(f.type || ""))) problem = t("fileType");
      // Photos are made smaller before sending; other files must already fit.
      else if (f.size > MAX_FILE_BYTES && !f.type.startsWith("image/")) problem = te("fileTooBig");
      else return true;
      return false;
    });
    const room = MAX_OUTBOX - outbox.length;
    if (ok.length > room) problem = t("tooManyFiles", { max: MAX_OUTBOX });
    const added = ok.slice(0, Math.max(0, room)).map((file) => ({
      id: ++outboxSeq.current,
      file,
      preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      caption: "",
    }));
    setError(problem);
    if (added.length === 0) return;
    setOutbox((list) => [...list, ...added]);
    inputRef.current?.focus();
  }

  function removeFromOutbox(id: number) {
    setOutbox((list) => {
      const gone = list.find((x) => x.id === id);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return list.filter((x) => x.id !== id);
    });
  }

  function setOutboxCaption(id: number, caption: string) {
    setOutbox((list) => list.map((x) => (x.id === id ? { ...x, caption } : x)));
  }

  /** Sends every waiting file, one after another, each with its own note (typed
   *  under it). The message in the main box goes after them, as its own message —
   *  photos first, then the words (owner, 2026-12-18). */
  async function sendOutbox() {
    const items = outbox;
    const boxText = text.trim();
    // A reply goes with the typed message; with no message, with the first file.
    let reply = boxText ? null : replyTo;
    const textReply = boxText ? replyTo : null;
    // The box is emptied once, now: anything typed while the files go out is kept.
    setOutbox([]);
    setText("");
    setReplyTo(null);
    setPicked([]);
    setShowUnreadLine(false);
    for (const item of items) {
      const { blob, name } = await shrinkImage(item.file);
      const caption = item.caption.trim();
      const sent = await sendFile(blob, name, caption, reply, false, resolveMentions(caption));
      if (sent) reply = null;
      if (item.preview) URL.revokeObjectURL(item.preview);
    }
    if (boxText) {
      tempSeq.current += 1;
      deliver(`tmp-${tempSeq.current}`, boxText, textReply, resolveMentions(boxText));
    }
  }

  function copyText(body: string) {
    navigator.clipboard
      .writeText(body)
      .then(() => toast.success(t("copied")))
      .catch(() => toast.error(t("copyFailed")));
  }

  /** Pin (or unpin, with null) a message at the top of the chat for everyone. */
  function pinMessage(m: ChatMessage | null) {
    const before = pinned;
    setPinned(m);
    void pinChatMessageAction(conversationId, m?.id ?? null).then((r) => {
      if (r.ok) return;
      setPinned(before);
      toast.error(te("generic"));
    });
  }

  /** Swipe right on a message to reply (phones). */
  function swipeMove(m: ChatMessage, e: React.TouchEvent) {
    moveCancelsLongPress(e);
    const touch = e.touches[0];
    const start = touchStart.current;
    if (!touch || !start || !canPost || selectMode || m.deleted || m.id.startsWith("tmp-")) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (dx > 8 && dy < 30) setSwipe({ id: m.id, dx: Math.min(dx, 90) });
    else if (swipe?.id === m.id) setSwipe(null);
  }
  function swipeEnd(m: ChatMessage) {
    endLongPressTimer();
    if (swipe?.id === m.id && swipe.dx >= 60) {
      setReplyTo(m);
      inputRef.current?.focus();
    }
    setSwipe(null);
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(t("voiceNotSupported"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = pickRecordingType();
      const recorder = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: 32_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        if (!sendOnStop.current) return; // cancelled
        const blob = new Blob(chunks, { type: baseMime(recorder.mimeType || "audio/webm") });
        const ext = recordingExt(blob.type);
        void sendFile(
          blob,
          `voice-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`,
        );
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording({ started: Date.now() });
    } catch {
      toast.error(t("micBlocked"));
    }
  }

  function stopRecording(sendIt: boolean) {
    sendOnStop.current = sendIt;
    recorderRef.current?.stop();
    setRecording(null);
  }

  function react(message: ChatMessage, emoji: string) {
    setReactFor(null);
    const mine = message.reactions.find((r) => r.emoji === emoji)?.by.includes(meId) ?? false;
    noteMyChange(myChanges.current, message.id);
    setMessages((list) =>
      list.map((m) =>
        m.id === message.id
          ? { ...m, reactions: applyReaction(m.reactions, emoji, meId, !mine) }
          : m,
      ),
    );
    void toggleReactionAction(message.id, emoji);
  }

  function votePollOption(message: ChatMessage, optionId: string) {
    if (!message.poll) return;
    const pollId = message.poll.id;
    noteMyChange(myChanges.current, message.id);
    setMessages((list) =>
      list.map((m) => {
        if (m.id !== message.id || !m.poll) return m;
        const hadAnyVote = m.poll.options.some((o) => o.mine);
        const turningOn = !m.poll.options.find((o) => o.id === optionId)?.mine;
        const options = m.poll.options.map((o) => {
          if (o.id === optionId) {
            return { ...o, mine: turningOn, votes: o.votes + (turningOn ? 1 : -1) };
          }
          // Single-choice: picking a new option takes back any other vote I had.
          if (!m.poll!.multiple && turningOn && o.mine) {
            return { ...o, mine: false, votes: o.votes - 1 };
          }
          return o;
        });
        const hasAnyVote = options.some((o) => o.mine);
        const totalVoters =
          m.poll.totalVoters + (hasAnyVote === hadAnyVote ? 0 : hasAnyVote ? 1 : -1);
        return { ...m, poll: { ...m.poll, options, totalVoters } };
      }),
    );
    void votePollAction(pollId, optionId);
  }

  // --- multi-select (pick several messages, then forward / star / delete together) ----

  function startSelecting(messageId: string) {
    setMoreFor(null);
    setSearchOpen(false);
    setSelectMode(true);
    setSelected(new Set([messageId]));
  }

  function toggleSelected(messageId: string) {
    setSelected((set) => {
      const next = new Set(set);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
    setConfirmBulkDelete(false);
  }

  function bulkStar() {
    const ids = [...selected];
    ids.forEach((id) => noteMyChange(myChanges.current, id));
    setMessages((list) =>
      list.map((m) => (selected.has(m.id) ? { ...m, starred: !m.starred } : m)),
    );
    ids.forEach((id) => void toggleStarAction(id));
    exitSelectMode();
  }

  function bulkHideForMe() {
    const ids = [...selected];
    ids.forEach((id) => hiddenIds.current.add(id));
    setMessages((list) => list.filter((m) => !selected.has(m.id)));
    ids.forEach((id) => void hideForMeAction(id));
    exitSelectMode();
  }

  function bulkDeleteForEveryone() {
    const ids = [...selected];
    ids.forEach((id) => noteMyChange(myChanges.current, id));
    setMessages((list) => list.map((m) => (selected.has(m.id) ? asDeleted(m) : m)));
    ids.forEach((id) => void deleteForEveryoneAction(id));
    exitSelectMode();
  }

  // --- rendering ----------------------------------------------------------------
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit" });
  const day = (iso: string) => {
    const rel = relativeDay(iso, new Date(now));
    if (rel) return t(rel);
    return format.dateTime(new Date(iso), { weekday: "long", day: "numeric", month: "long" });
  };

  /** The message text, cut short with "Read more" when it is long. */
  function renderLongBody(m: ChatMessage) {
    const short = shortenBody(m.body);
    if (short === null) return renderBody(m);
    const open = expanded.has(m.id);
    return (
      <>
        {open ? renderBody(m) : <>{renderBody({ ...m, body: short })}… </>}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => {
              const next = new Set(prev);
              if (open) next.delete(m.id);
              else next.add(m.id);
              return next;
            });
          }}
          className="text-focus ml-1 font-semibold hover:underline"
        >
          {open ? t("readLess") : t("readMore")}
        </button>
      </>
    );
  }

  function renderBody(m: ChatMessage) {
    const mentionNames = m.mentions.map((id) => names.people[id]).filter(Boolean) as string[];
    // "@all" tags everyone, not one stored name — highlighted whenever it's really
    // there, same as any other mention.
    const tokens = /(^|\s)@all(?=$|[^a-zA-Z0-9_])/i.test(m.body)
      ? [...mentionNames, ALL_MENTION.name]
      : mentionNames;
    const pattern =
      tokens.length === 0
        ? null
        : new RegExp(`(${tokens.map((n) => escapeRegExp(`@${n}`)).join("|")})`, "gi");
    const leaf = (text: string, key: string): ReactNode =>
      !pattern
        ? text
        : text.split(pattern).map((part, i) =>
            i % 2 === 1 ? (
              <strong key={`${key}-${i}`} className="font-semibold text-tick-read">
                {part}
              </strong>
            ) : (
              <Fragment key={`${key}-${i}`}>{part}</Fragment>
            ),
          );
    // Web links stay whole and open in a new tab (blue, like WhatsApp); the text in
    // between keeps its *bold* / _italic_ formatting and @mentions.
    return m.body.split(LINK_PATTERN).map((part, i) =>
      i % 2 === 1 ? (
        <a
          key={`link-${i}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="[overflow-wrap:anywhere] text-tick-read underline hover:opacity-80"
        >
          {part}
        </a>
      ) : (
        <Fragment key={`text-${i}`}>
          {renderSegments(formatSegments(part), (text, key) => leaf(text, `${i}-${key}`))}
        </Fragment>
      ),
    );
  }

  function renderFile(f: ChatFile) {
    const k = fileKind(f.mime);
    if (k === "image") {
      return (
        <button type="button" onClick={() => openPhoto(f.id)} className="cs-photo block max-w-none">
          {/* One steady width for every photo, like WhatsApp, so a chat full of photos
              lines up neatly. The real aspect ratio is kept; only a very tall photo (a
              long report screenshot) is trimmed at the bottom here — tapping it opens
              the whole thing in the viewer. */}
          <ChatPhoto
            src={fileUrl(f)}
            alt={f.name}
            className="block max-h-80 w-[240px] max-w-[70vw] object-cover object-top lg:w-[320px]"
          />
        </button>
      );
    }
    if (k === "audio") {
      return (
        <AudioPlayer
          src={fileUrl(f)}
          downloadHref={fileUrl(f, true)}
          className="my-1 w-60 max-w-full"
        />
      );
    }
    return (
      <a
        href={fileUrl(f)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.preventDefault();
          openFileInNewTab(fileUrl(f));
        }}
        className="cs-file mb-1 flex min-h-12 items-center gap-2 rounded-lg bg-black/5 px-2 py-2 dark:bg-white/10"
      >
        <FileTypeIcon name={f.name} mime={f.mime} className="size-7" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{f.name}</span>
          <span className="block text-xs opacity-70">
            {fileTypeLabel(f.name, f.mime)} · {humanSize(f.size)}
          </span>
        </span>
      </a>
    );
  }

  const snippet = (m: ChatMessage) => {
    if (m.deleted) return t("deletedMessage");
    const base =
      stripFormatting(m.body) ||
      (m.file
        ? fileKind(m.file.mime) === "image"
          ? `📷 ${t("photo")}`
          : fileKind(m.file.mime) === "audio"
            ? `🎤 ${t("voiceMessage")}`
            : `📄 ${m.file.name}`
        : "");
    return base.length > 90 ? `${base.slice(0, 89)}…` : base;
  };
  // Ctrl + V anywhere in an open chat (not only in the box) adds a copied photo or file.
  const addFilesRef = useRef(addFiles);
  const outboxRef = useRef(outbox);
  useEffect(() => {
    addFilesRef.current = addFiles;
    outboxRef.current = outbox;
  });
  useEffect(() => {
    if (!canPost) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || target?.closest("input, textarea, [contenteditable='true']"))
        return;
      const files = filesFrom(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      addFilesRef.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [canPost]);
  // Free the photo previews when leaving the chat.
  useEffect(
    () => () => {
      for (const item of outboxRef.current) if (item.preview) URL.revokeObjectURL(item.preview);
    },
    [],
  );

  // The message box grows with what you type (up to about 40% of the screen) — and only
  // shows its own scrollbar once it has actually reached that cap (otherwise a growing
  // box would briefly show one on every keystroke).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    setComposerAtMax(el.scrollHeight > el.clientHeight);
  }, [text]);
  useEffect(() => {
    const onResize = () => {
      const el = inputRef.current;
      if (el) setComposerAtMax(el.scrollHeight > el.clientHeight);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // A message's floating toolbar: :hover on desktop (CSS), a long press on mobile (here).
  // A short tap elsewhere while one is open closes it.
  function startLongPress(id: string, e: React.TouchEvent) {
    if (selectMode) return;
    const touch = e.touches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    longPressTimer.current = setTimeout(() => setLongPressId(id), 500);
  }
  function moveCancelsLongPress(e: React.TouchEvent) {
    const touch = e.touches[0];
    const start = touchStart.current;
    if (!touch || !start || !longPressTimer.current) return;
    if (Math.abs(touch.clientX - start.x) > 10 || Math.abs(touch.clientY - start.y) > 10) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }
  function endLongPressTimer() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }
  useEffect(() => {
    if (!longPressId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-toolbar-msg="${longPressId}"]`)) return;
      setLongPressId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [longPressId]);
  // The composer's "+" menu closes on a tap anywhere else.
  useEffect(() => {
    if (!attachMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-attach-menu]")) return;
      setAttachMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [attachMenuOpen]);
  // The reaction picker (not a Radix menu, unlike MessageMoreMenu, which already closes
  // itself this way) closes on an outside tap or Escape.
  useEffect(() => {
    if (!reactFor) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-toolbar-msg="${reactFor}"]`)) return;
      setReactFor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setReactFor(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [reactFor]);
  // Esc, like WhatsApp Web: first closes whatever is open in the chat (the "+" menu,
  // selecting, search, editing, a reply), and when nothing is, closes the chat itself.
  // Pop-ups (sheets, the photo viewer, menus) close themselves and are left alone.
  const onEscape = useRef<() => void>(() => {});
  useEffect(() => {
    onEscape.current = () => {
      if (attachMenuOpen) return setAttachMenuOpen(false);
      if (reactFor || mentionQuery !== null || recording) return;
      if (selectMode) return exitSelectMode();
      if (searchOpen) return setSearchOpen(false);
      if (editing) {
        setEditing(null);
        setText("");
        return;
      }
      if (replyTo) return setReplyTo(null);
      router.push("/messages");
    };
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [data-radix-popper-content-wrapper]')) return;
      onEscape.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // Any open per-message menu also closes on scrolling the conversation or resizing
  // the window (closing it when the conversation itself changes is handled above,
  // during render, since that doesn't need a browser event to react to).
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const closeMenus = () => {
      setReactFor(null);
      setMoreFor(null);
    };
    box.addEventListener("scroll", closeMenus, { passive: true });
    window.addEventListener("resize", closeMenus);
    return () => {
      box.removeEventListener("scroll", closeMenus);
      window.removeEventListener("resize", closeMenus);
    };
  }, []);

  // MV Announcements' welcome card shows in place of the message list until a real
  // (non-system) message exists — group-created/renamed system events don't count.
  const isEmptyAnnouncement = kind === "announcement" && messages.every((m) => m.kind === "system");

  // A run of 3+ consecutive system events (membership/admin changes), on the same
  // day, collapses into one "N group activity updates" summary instead of a pill
  // each — a CSV team sync or a round of admin changes used to read as a wall of
  // near-identical lines. Purely how they're drawn: nothing here changes what's
  // stored, and a run never crosses a non-system message or a day boundary.
  const systemGroups = useMemo(() => {
    const runs = new Map<string, ChatMessage[]>(); // head message id -> whole run
    const hidden = new Set<string>(); // every id in a run except its head
    let i = 0;
    while (i < messages.length) {
      const m = messages[i]!;
      if (m.kind !== "system" || !parseSystemEvent(m.body)) {
        i++;
        continue;
      }
      const day0 = new Date(m.createdAt).toDateString();
      const run = [m];
      let j = i + 1;
      while (j < messages.length) {
        const mm = messages[j]!;
        if (mm.kind !== "system" || !parseSystemEvent(mm.body)) break;
        if (new Date(mm.createdAt).toDateString() !== day0) break;
        run.push(mm);
        j++;
      }
      if (run.length >= 3) {
        runs.set(m.id, run);
        for (const one of run.slice(1)) hidden.add(one.id);
      }
      i = j;
    }
    return { runs, hidden };
  }, [messages]);

  const photoGroups = useMemo(() => groupPhotoRuns(messages), [messages]);

  const busy = pending || uploading;
  const seconds = recording ? Math.floor((now - recording.started) / 1000) : 0;

  return (
    <div
      data-chat-theme={kind === "dm" ? "personal" : "group"}
      style={
        myPhoto
          ? ({
              ...themeOverride,
              "--cs-bg": `url("${myPhoto}") center / cover no-repeat`,
            } as CSSProperties)
          : themeOverride
      }
      // On a phone the open chat fills the screen edge to edge, down to the bottom
      // menu, like WhatsApp — the negative margins cancel the page's own padding
      // (px-4 pt-6 pb-28 in the app layout) so it no longer floats like a pop-up
      // card. From lg up it is the rounded panel next to the chat list again.
      data-skin={skin}
      data-bg={chatBg}
      className="chat-skin relative -mx-4 -mt-6 -mb-28 flex h-[calc(100dvh-4.0625rem-env(safe-area-inset-bottom))] flex-col overflow-hidden border-b border-line lg:mx-0 lg:mt-0 lg:mb-0 lg:h-full lg:rounded-2xl lg:border"
      onDragEnter={(e) => {
        if (!canPost || !hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!canPost || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!canPost || !hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(filesFrom(e.dataTransfer));
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-4 border-dashed border-wa-green bg-surface/90 text-lg font-semibold text-wa-green">
          <Upload className="size-10" aria-hidden />
          {t("dropToSend")}
        </div>
      )}
      {selectMode ? (
        <header className="flex min-h-14 items-center gap-1 border-b border-line bg-surface px-2 py-2 lg:px-4">
          <button
            type="button"
            onClick={exitSelectMode}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
            aria-label={t("cancel")}
          >
            <X className="size-5" aria-hidden />
          </button>
          <p className="min-w-0 flex-1 truncate font-semibold">
            {t("selectedCount", { count: selected.size })}
          </p>
          <button
            type="button"
            disabled={selected.size === 0}
            onClick={() => setForwarding([...selected])}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken disabled:opacity-40"
            aria-label={t("forward")}
          >
            <Forward className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            disabled={selected.size === 0}
            onClick={bulkStar}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken disabled:opacity-40"
            aria-label={t("star")}
          >
            <Star className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            disabled={selected.size === 0}
            onClick={() => setConfirmBulkDelete(true)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-red hover:bg-sunken disabled:opacity-40"
            aria-label={t("delete")}
          >
            <Trash2 className="size-5" aria-hidden />
          </button>
        </header>
      ) : (
        <header className="cs-header flex min-h-14 items-center gap-2 px-2 py-2 lg:px-4">
          <Link
            href="/messages"
            className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken lg:hidden"
            aria-label={t("backToChats")}
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <span className="relative inline-flex shrink-0" aria-hidden>
            <ConversationAvatar
              kind={kind}
              photoUrl={photoFileId ? `/api/files/${photoFileId}` : null}
              personId={kind === "dm" ? otherId : null}
              colorSeed={conversationId}
            />
            {kind === "dm" && otherId && online.has(otherId) && (
              <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-surface bg-wa-green" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            {kind === "assistant" ? (
              <h1 className="truncate text-xl leading-tight font-semibold">{title}</h1>
            ) : (
              <h1 className="truncate text-xl leading-tight font-semibold">
                <Link href={`/messages/${conversationId}/info`} className="hover:underline">
                  {title}
                </Link>
              </h1>
            )}
            {status && (
              <p
                className={cn(
                  "truncate text-sm",
                  typingNow.length > 0 || status === t("online") ? "text-wa-green" : "text-muted",
                )}
                aria-live="polite"
              >
                {status}
              </p>
            )}
          </div>
          {kind === "dm" && callNumber && (
            <a
              href={`tel:${callNumber}`}
              className="ml-auto flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-text shadow-xs hover:bg-sunken"
              aria-label={t("call", { name: title })}
              title={t("call", { name: title })}
            >
              <Phone className="size-4" aria-hidden />
              <span className="hidden sm:inline" aria-hidden>
                {t("callShort")}
              </span>
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((o) => !o);
              setSearchText("");
            }}
            aria-expanded={searchOpen}
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-text shadow-xs hover:bg-sunken",
              !(kind === "dm" && callNumber) && "ml-auto",
            )}
            aria-label={t("searchInChat")}
          >
            <Search className="size-5" aria-hidden />
          </button>
          <ChatSkinPicker theme={chatTheme} canSetForEveryone={canSetChatTheme} />
        </header>
      )}
      {confirmBulkDelete && (
        <div
          role="group"
          aria-label={t("deleteTitle")}
          className="glass flex flex-wrap items-center gap-2 border-b border-line px-3 py-2"
        >
          <p className="text-sm font-semibold">
            {t("deleteSelectedTitle", { count: selected.size })}
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            {[...selected].every((id) => {
              const msg = messages.find((x) => x.id === id);
              return msg?.senderId === meId && msg.kind === "text" && !msg.deleted;
            }) && (
              <Button variant="danger" size="sm" onClick={bulkDeleteForEveryone}>
                {t("deleteForEveryone")}
              </Button>
            )}
            <Button variant="danger" size="sm" onClick={bulkHideForMe}>
              {t("hideForMe")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmBulkDelete(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
      {searchOpen && (
        <div className="border-b border-line bg-surface px-3 py-2">
          <input
            type="search"
            autoFocus
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t("searchInChat")}
            aria-label={t("searchInChat")}
            className="min-h-11 w-full rounded-full border border-line bg-sunken px-4 text-base"
          />
          {searchText.trim().length >= 2 && (
            <ul className="mt-2 max-h-60 overflow-y-auto">
              {messages
                .filter(
                  (m) =>
                    m.kind !== "system" &&
                    m.body.toLowerCase().includes(searchText.trim().toLowerCase()),
                )
                .slice(-50)
                .reverse()
                .map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        flashMessage(m.id);
                      }}
                      className="flex min-h-11 w-full flex-col items-start rounded-lg px-2 py-1 text-left hover:bg-sunken"
                    >
                      <span className="text-xs text-muted">
                        {nameOf(m.senderId)} · {day(m.createdAt)} {time(m.createdAt)}
                      </span>
                      <span className="line-clamp-2 text-sm">{m.body}</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {pinned && !selectMode && (
        <div className="flex items-center gap-1 border-b border-line bg-surface px-2 py-1 lg:px-4">
          <button
            type="button"
            onClick={() => {
              if (!flashMessage(pinned.id))
                toast(t("pinnedMessage"), { description: snippet(pinned) });
            }}
            aria-label={t("goToPinned")}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left hover:bg-sunken"
          >
            <Pin className="size-4 shrink-0 text-wa-green" aria-hidden />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-wa-green">
                {t("pinnedMessage")}
              </span>
              <span className="block truncate text-sm">{snippet(pinned)}</span>
            </span>
          </button>
          {canPost && (
            <button
              type="button"
              onClick={() => pinMessage(null)}
              aria-label={t("unpinMessage")}
              title={t("unpinMessage")}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onListScroll}
          data-no-pull
          className="chat-watermark min-h-0 chat-scrollbar flex-1 overflow-y-auto overscroll-contain px-3 py-4 lg:px-8"
          style={{
            // A flat --chat-bg fill read as dull (owner, 2026-12-12: "the background in
            // the message section is also looking like dull") — a faint top-to-bottom
            // wash toward the app's own accent gives it a little life without fighting
            // the watermark pattern layered on top of this same element.
            background: "transparent",
          }}
        >
          {/* A short thread hugs the bottom, right above the composer, like WhatsApp —
            not stranded at the top with empty space below it. `justify-end` only
            changes anything while the thread is shorter than the scroll box: once it
            grows past that, this box scrolls exactly as it did before (loadOlder's own
            scroll-position math above is unaffected either way, and the mount/new-
            message "jump to bottom" is still the explicit scrollIntoView on bottomRef,
            not this). */}
          <div className="flex min-h-full flex-col justify-end">
            {loadFailed && (
              <p
                role="alert"
                className="mx-auto mb-3 max-w-sm rounded-lg border border-red/40 bg-surface px-3 py-2 text-center text-sm text-red"
              >
                {t("loadFailed")}
              </p>
            )}
            {!loadFailed && isEmptyAnnouncement ? (
              <AnnouncementWelcome />
            ) : (
              <>
                {hasOlder && (
                  <div className="mb-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void loadOlder()}
                      disabled={loadingOlder}
                      className="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-xs hover:bg-sunken disabled:opacity-60"
                    >
                      {loadingOlder ? t("loadingOlder") : t("loadOlder")}
                    </button>
                  </div>
                )}
                {messages.length === 0 && !loadFailed && <EmptyChatState kind={kind} />}
                <ol className="flex flex-col">
                  {messages.map((m, i) => (
                    <Fragment key={m.id}>
                      {showUnreadLine && firstUnread?.id === m.id && (
                        <li id="unread-line" className="my-3 flex scroll-mt-4 justify-center">
                          <p className="rounded-lg border border-line bg-surface/95 px-3 py-1 text-xs font-semibold text-wa-green shadow-xs">
                            {t("unreadMessages", { count: firstUnread.count })}
                          </p>
                        </li>
                      )}
                      {(() => {
                        if (systemGroups.hidden.has(m.id)) return null;
                        if (photoGroups.hidden.has(m.id)) return null;
                        const groupRun = systemGroups.runs.get(m.id);
                        if (groupRun) {
                          return (
                            <SystemActivityGroup
                              key={m.id}
                              messages={groupRun}
                              meId={meId}
                              nameOf={nameOf}
                            />
                          );
                        }
                        const event = m.kind === "system" ? parseSystemEvent(m.body) : null;
                        if (event) {
                          return (
                            <li key={m.id} id={`msg-${m.id}`} className="my-1 flex justify-center">
                              <p className="max-w-[85%] rounded-lg border border-line bg-surface/90 px-3 py-1 text-center text-xs text-muted shadow-xs">
                                {systemEventText(
                                  event,
                                  (id) => (id === meId ? t("you") : nameOf(id)),
                                  (key, values) => tg(key as "sys.created", values),
                                )}
                              </p>
                            </li>
                          );
                        }
                        const mine = m.senderId === meId;
                        const prev = messages[i - 1];
                        const newDay =
                          !prev ||
                          new Date(prev.createdAt).toDateString() !==
                            new Date(m.createdAt).toDateString();
                        const firstOfRun = !prev || prev.senderId !== m.senderId || newDay;
                        const showName = !mine && kind !== "dm" && firstOfRun;
                        const photoRun = photoGroups.runs.get(m.id);
                        if (photoRun) {
                          return (
                            <PhotoGroup
                              key={m.id}
                              messages={photoRun}
                              mine={mine}
                              showName={showName}
                              avatarColumn={!mine && kind !== "dm"}
                              firstOfRun={firstOfRun}
                              dayLabel={newDay ? day(m.createdAt) : null}
                              nameOf={nameOf}
                              time={time}
                              tickState={tickState}
                              onOpen={(f) => openPhoto(f.id)}
                              renderCaption={renderBody}
                              skin={skin}
                              pinned={!!pinned && photoRun.some((x) => x.id === pinned.id)}
                              onPin={
                                canPost && !selectMode
                                  ? () =>
                                      pinMessage(
                                        pinned && photoRun.some((x) => x.id === pinned.id)
                                          ? null
                                          : photoRun[0]!,
                                      )
                                  : undefined
                              }
                            />
                          );
                        }
                        const { quoted, fromChat } = quoteFor(m.replyTo);
                        const mentionsMe = m.mentions.includes(meId);
                        const tick = mine ? tickState(m) : "none";
                        const linkUrl = !m.deleted && m.kind === "text" ? firstUrl(m.body) : null;
                        // A photo stands on its own (no box around it), its note in a
                        // small bubble under it — the soft chat look (owner, 2026-12-18).
                        const photoMsg =
                          !m.deleted && m.file !== null && fileKind(m.file.mime) === "image";
                        // The time can share the text's last line only when text ends the bubble.
                        const metaInline =
                          !!m.body && m.kind !== "stats" && m.kind !== "poll" && !linkUrl;
                        const meta = (
                          <>
                            {m.starred && (
                              <Star className="size-3 fill-current" aria-label={t("starred")} />
                            )}
                            {m.edited && <span className="italic">{t("edited")}</span>}
                            {time(m.createdAt)}
                            {mine && failed.has(m.id) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  deliver(m.id, m.body, quoteFor(m.replyTo).quoted, m.mentions)
                                }
                                className="flex items-center gap-0.5 font-semibold text-red underline"
                              >
                                <AlertCircle className="size-3.5" aria-hidden />
                                {t("notSentRetry")}
                              </button>
                            ) : mine && m.id.startsWith("tmp-") ? (
                              <Clock3 className="size-3.5" aria-label={t("sending")} />
                            ) : tick === "read" ? (
                              <CheckCheck
                                className="size-4 text-tick-read opacity-100"
                                aria-label={t("read")}
                              />
                            ) : tick === "delivered" ? (
                              <CheckCheck className="size-4" aria-label={t("delivered")} />
                            ) : tick === "sent" ? (
                              <Check className="size-4" aria-label={t("sent")} />
                            ) : null}
                          </>
                        );
                        return (
                          <li
                            key={m.id}
                            id={`msg-${m.id}`}
                            className={cn(
                              "flex scroll-mt-4 flex-col",
                              firstOfRun ? "mt-3" : "mt-1",
                            )}
                          >
                            {newDay && (
                              <p className="cs-pill my-2 self-center rounded-full border border-line/60 px-3 py-1 text-xs font-medium text-muted shadow-xs">
                                {day(m.createdAt)}
                              </p>
                            )}
                            <div
                              className={cn(
                                // justify-start (not self-end/self-start) on purpose: aligning
                                // this row itself via align-self made Chromium miscompute a
                                // short message's own width two flex levels down, wrapping
                                // "Hi" and its time onto their own line even with room to
                                // spare. Keeping the row stretched and only pushing its
                                // children with justify-content avoids that bug entirely.
                                "flex items-end justify-start gap-2",
                                mine && "flex-row-reverse",
                              )}
                            >
                              {selectMode && !m.id.startsWith("tmp-") && (
                                <button
                                  type="button"
                                  onClick={() => toggleSelected(m.id)}
                                  aria-pressed={selected.has(m.id)}
                                  aria-label={t("select")}
                                  className={cn(
                                    "mb-1 flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                                    selected.has(m.id)
                                      ? "border-wa-green bg-wa-green text-white"
                                      : "border-line bg-surface",
                                  )}
                                >
                                  {selected.has(m.id) && <Check className="size-4" aria-hidden />}
                                </button>
                              )}
                              {/* A sender's picture, once per run of their messages in a group chat
                          (never a DM — the header already says who that is). A fixed-width
                          spacer on every other message in the run keeps bubbles aligned
                          under it, shown or not. */}
                              {mine && (
                                <div className="cs-my-avatar w-8 shrink-0 self-start">
                                  {firstOfRun && (
                                    <ConversationAvatar kind="dm" personId={meId} size={32} />
                                  )}
                                </div>
                              )}
                              {!mine && kind !== "dm" && (
                                <div className="w-7 shrink-0 self-end">
                                  {showName && (
                                    <ConversationAvatar kind="dm" personId={m.senderId} size={28} />
                                  )}
                                </div>
                              )}
                              <div
                                data-toolbar-msg={m.id}
                                className={cn(
                                  "group relative flex max-w-[85%] flex-col md:max-w-[75%] lg:max-w-[65%]",
                                  mine ? "items-end" : "items-start",
                                  selectMode && !m.id.startsWith("tmp-") && "cursor-pointer",
                                )}
                                onClick={
                                  selectMode && !m.id.startsWith("tmp-")
                                    ? () => toggleSelected(m.id)
                                    : undefined
                                }
                                onTouchStart={(e) => startLongPress(m.id, e)}
                                onTouchMove={(e) => swipeMove(m, e)}
                                onTouchEnd={() => swipeEnd(m)}
                                onTouchCancel={() => swipeEnd(m)}
                                style={
                                  swipe?.id === m.id
                                    ? { transform: `translateX(${swipe.dx}px)` }
                                    : undefined
                                }
                              >
                                {swipe?.id === m.id && (
                                  <span
                                    className="absolute top-1/2 -left-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-wa-green shadow-xs"
                                    style={{ opacity: Math.min(1, swipe.dx / 60) }}
                                    aria-hidden
                                  >
                                    <Reply className="size-4" />
                                  </span>
                                )}
                                <div
                                  data-side={mine ? "mine" : "other"}
                                  data-first={firstOfRun}
                                  className={cn(
                                    "relative",
                                    photoMsg
                                      ? // The photo sets the width; its note wraps under it.
                                        cn(
                                          "cs-photo-msg flex w-min flex-col gap-1",
                                          mine ? "items-end" : "items-start",
                                        )
                                      : "cs-bubble",
                                    mentionsMe && !mine && "ring-2 ring-haldi",
                                  )}
                                  onDoubleClick={(e) => {
                                    // Double-click a message (mouse) for a quick 👍, like a tap-to-like.
                                    if (selectMode || m.deleted || m.id.startsWith("tmp-")) return;
                                    if (
                                      (e.target as HTMLElement).closest("a, button, audio, input")
                                    )
                                      return;
                                    window.getSelection()?.removeAllRanges();
                                    react(m, QUICK_REACTIONS[0]);
                                  }}
                                >
                                  {showName && (
                                    <span
                                      className="block text-xs font-semibold"
                                      style={{ color: senderColorVar(m.senderId ?? "") }}
                                    >
                                      {nameOf(m.senderId)}
                                    </span>
                                  )}
                                  {m.forwarded && (
                                    <span className="mb-0.5 flex items-center gap-1 text-xs italic opacity-70">
                                      <Forward className="size-3" aria-hidden />{" "}
                                      {t("forwardedLabel")}
                                    </span>
                                  )}
                                  {m.replyTo && (
                                    <a
                                      href={
                                        fromChat
                                          ? `/messages/${fromChat.conversationId}#msg-${fromChat.id}`
                                          : quoted
                                            ? `#msg-${quoted.id}`
                                            : undefined
                                      }
                                      className="mb-1 flex items-stretch gap-2 overflow-hidden rounded-md border-l-4 border-wa-green bg-black/5 text-sm dark:bg-white/10"
                                    >
                                      <span className="min-w-0 flex-1 px-2 py-1">
                                        <span className="block truncate font-semibold text-wa-green">
                                          {quoted
                                            ? fromChat
                                              ? `${quoted.senderId === meId ? t("you") : nameOf(quoted.senderId)} · ${chatNameOf(fromChat)}`
                                              : nameOf(quoted.senderId)
                                            : t("reply")}
                                        </span>
                                        <span className="line-clamp-2 opacity-80">
                                          {quoted ? snippet(quoted) : t("olderMessage")}
                                        </span>
                                      </span>
                                      {quoted?.file && fileKind(quoted.file.mime) === "image" && (
                                        <ChatPhoto
                                          src={fileUrl(quoted.file)}
                                          alt={quoted.file.name}
                                          className="size-14 shrink-0 object-cover"
                                        />
                                      )}
                                    </a>
                                  )}
                                  {m.deleted && (
                                    <span className="inline-flex items-center gap-1.5 italic opacity-70">
                                      <Ban className="size-4" aria-hidden />
                                      {mine ? t("youDeleted") : t("deletedMessage")}
                                    </span>
                                  )}
                                  {m.file && renderFile(m.file)}
                                  {/* The stats card below already shows everything this
                              message is about — its own `body` only backs the chat
                              list's preview line, search and notifications, never
                              shown twice here. */}
                                  {m.body && m.kind !== "stats" && photoMsg && (
                                    <div
                                      data-side={mine ? "mine" : "other"}
                                      className="cs-bubble cs-caption relative w-full"
                                    >
                                      <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
                                        {renderLongBody(m)}
                                        <span
                                          className="invisible ml-2 inline-flex items-center gap-0.5 align-middle text-[11px] whitespace-nowrap"
                                          aria-hidden
                                        >
                                          {meta}
                                        </span>
                                      </span>
                                      <span className="cs-meta absolute flex items-center gap-0.5 text-[11px] whitespace-nowrap opacity-70">
                                        {meta}
                                      </span>
                                    </div>
                                  )}
                                  {m.body && m.kind !== "stats" && !photoMsg && (
                                    <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
                                      {renderLongBody(m)}
                                      {/* Same size as the time beside it, so it never covers
                                          the last word, however long ("edited", ticks). */}
                                      {metaInline && (
                                        <span
                                          className="invisible ml-2 inline-flex items-center gap-0.5 align-middle text-[11px] whitespace-nowrap"
                                          aria-hidden
                                        >
                                          {meta}
                                        </span>
                                      )}
                                    </span>
                                  )}
                                  {linkUrl && <LinkPreviewCard url={linkUrl} />}
                                  {m.kind === "poll" && m.poll && (
                                    <PollMessage
                                      poll={m.poll}
                                      onVote={(optionId) => votePollOption(m, optionId)}
                                    />
                                  )}
                                  {m.kind === "stats" && m.stats && (
                                    <StatsMessage stats={m.stats} />
                                  )}
                                  {/* Time, "edited" and ticks: always the bubble's bottom-right
                                      corner. After text that ends the bubble it sits on the
                                      last line (an invisible copy in the text keeps room for
                                      it); otherwise on its own line under the content. */}
                                  {!(photoMsg && m.body) && (
                                    <span
                                      className={cn(
                                        "flex items-center justify-end gap-0.5 text-[11px] whitespace-nowrap",
                                        photoMsg
                                          ? "absolute right-2 bottom-2 rounded-full bg-black/45 px-2 py-0.5 text-white"
                                          : metaInline
                                            ? "cs-meta absolute opacity-70"
                                            : "mt-1 opacity-70",
                                      )}
                                    >
                                      {meta}
                                    </span>
                                  )}
                                </div>

                                {m.reactions.length > 0 && (
                                  <div className="-mt-1 flex flex-wrap gap-1 px-1">
                                    {m.reactions.map((r) => {
                                      const byMe = r.by.includes(meId);
                                      const who = r.by
                                        .map((id) => (id === meId ? t("you") : nameOf(id)))
                                        .join(", ");
                                      return (
                                        <button
                                          key={r.emoji}
                                          type="button"
                                          onClick={() => react(m, r.emoji)}
                                          aria-pressed={byMe}
                                          aria-label={t("reactedBy", {
                                            emoji: r.emoji,
                                            names: who,
                                          })}
                                          title={who}
                                          className={cn(
                                            "inline-flex min-h-7 items-center gap-1 rounded-full border bg-surface px-1.5 text-xs shadow-xs pointer-coarse:min-h-9 pointer-coarse:px-2",
                                            byMe ? "border-wa-green font-semibold" : "border-line",
                                          )}
                                        >
                                          {r.emoji} {r.by.length > 1 && r.by.length}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* The message toolbar: floats above the bubble so it never pushes
                            later messages down. Revealed by :hover on a mouse (pointer-fine),
                            by keyboard focus (any device), a long press on touch (sets
                            longPressId, see startLongPress above), or while its own Reaction
                            or More menu is open — otherwise it would fade out the moment the
                            pointer leaves the bubble for a portaled dropdown that isn't a DOM
                            descendant of this :hover/focus-within group. */}
                                {!selectMode && (
                                  <div
                                    role="group"
                                    aria-label={t("more")}
                                    className={cn(
                                      "glass pointer-events-none absolute -top-4 z-10 flex items-center gap-0.5 rounded-full border border-line p-0.5 opacity-0 shadow-md transition-opacity duration-150 motion-reduce:transition-none",
                                      mine ? "right-1" : "left-1",
                                      "group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100",
                                      (longPressId === m.id ||
                                        reactFor === m.id ||
                                        moreFor === m.id) &&
                                        "pointer-events-auto opacity-100",
                                    )}
                                  >
                                    {!m.deleted && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setMoreFor(null);
                                          setReactFor(reactFor === m.id ? null : m.id);
                                        }}
                                        aria-expanded={reactFor === m.id}
                                        aria-label={t("react")}
                                        className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken"
                                      >
                                        <SmilePlus className="size-4" aria-hidden />
                                      </button>
                                    )}
                                    {canPost && !m.deleted && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLongPressId(null);
                                          setReplyTo(m);
                                          inputRef.current?.focus();
                                        }}
                                        aria-label={t("reply")}
                                        className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken"
                                      >
                                        <Reply className="size-4" aria-hidden />
                                      </button>
                                    )}
                                    {!m.id.startsWith("tmp-") && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLongPressId(null);
                                          setForwarding([m.id]);
                                        }}
                                        aria-label={t("forward")}
                                        className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken"
                                      >
                                        <Forward className="size-4" aria-hidden />
                                      </button>
                                    )}
                                    {!m.deleted && m.body.trim() !== "" && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLongPressId(null);
                                          copyText(m.body);
                                        }}
                                        aria-label={t("copy")}
                                        className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sunken"
                                      >
                                        <Copy className="size-4" aria-hidden />
                                      </button>
                                    )}
                                    {!m.id.startsWith("tmp-") && (
                                      <MessageMoreMenu
                                        message={m}
                                        mine={mine}
                                        open={moreFor === m.id}
                                        onOpenChange={(o) => {
                                          setLongPressId(null);
                                          setReactFor(null);
                                          setMoreFor(o ? m.id : null);
                                        }}
                                        canEdit={
                                          mine &&
                                          canPost &&
                                          m.kind === "text" &&
                                          !!m.body &&
                                          now - new Date(m.createdAt).getTime() < 60 * 60_000
                                        }
                                        onCopy={() =>
                                          copyText(
                                            m.kind === "stats" && m.stats
                                              ? formatStatsAsText(m.stats)
                                              : m.body,
                                          )
                                        }
                                        onForward={() => setForwarding([m.id])}
                                        onReplyPrivately={
                                          kind !== "dm" &&
                                          !mine &&
                                          m.senderId &&
                                          !m.id.startsWith("tmp-")
                                            ? () => replyPrivately(m.senderId!, m.id)
                                            : undefined
                                        }
                                        onSelect={() => startSelecting(m.id)}
                                        pinned={pinned?.id === m.id}
                                        onPin={
                                          canPost && !m.deleted && m.kind !== "system"
                                            ? () => pinMessage(pinned?.id === m.id ? null : m)
                                            : undefined
                                        }
                                        onStar={() => {
                                          noteMyChange(myChanges.current, m.id);
                                          setMessages((list) =>
                                            list.map((x) =>
                                              x.id === m.id ? { ...x, starred: !x.starred } : x,
                                            ),
                                          );
                                          void toggleStarAction(m.id);
                                        }}
                                        onEdit={() => {
                                          setEditing(m);
                                          setReplyTo(null);
                                          setText(m.body);
                                          inputRef.current?.focus();
                                        }}
                                        onInfo={() => setInfoFor(m)}
                                        onMakeTask={() =>
                                          openNewTask({
                                            title: (m.body || m.file?.name || "").slice(0, 300),
                                            from: { kind: "message", id: m.id },
                                          })
                                        }
                                        onHide={() => {
                                          hiddenIds.current.add(m.id);
                                          setMessages((list) => list.filter((x) => x.id !== m.id));
                                          void hideForMeAction(m.id);
                                        }}
                                        onDeleteForEveryone={
                                          mine && m.kind === "text"
                                            ? () => {
                                                const before = m;
                                                noteMyChange(myChanges.current, m.id);
                                                setMessages((list) =>
                                                  list.map((x) =>
                                                    x.id === m.id ? asDeleted(x) : x,
                                                  ),
                                                );
                                                void deleteForEveryoneAction(m.id).then((r) => {
                                                  if (r.ok) return;
                                                  toast.error(te("generic"));
                                                  setMessages((list) =>
                                                    list.map((x) =>
                                                      x.id === before.id ? before : x,
                                                    ),
                                                  );
                                                });
                                              }
                                            : undefined
                                        }
                                      />
                                    )}
                                  </div>
                                )}

                                {reactFor === m.id && (
                                  <div
                                    role="group"
                                    aria-label={t("react")}
                                    className={cn(
                                      "glass absolute -top-16 z-20 flex gap-1 rounded-full border border-line p-1 shadow-md",
                                      mine ? "right-1" : "left-1",
                                    )}
                                  >
                                    {QUICK_REACTIONS.map((emoji) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => {
                                          setReactFor(null);
                                          react(m, emoji);
                                        }}
                                        className="flex size-11 items-center justify-center rounded-full text-xl hover:bg-sunken"
                                      >
                                        {emoji}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReactFor(null);
                                        setEmojiFor(m);
                                      }}
                                      aria-label={t("moreEmojis")}
                                      title={t("moreEmojis")}
                                      className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
                                    >
                                      <Plus className="size-5" aria-hidden />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })()}
                    </Fragment>
                  ))}
                </ol>
                <div ref={bottomRef} />
              </>
            )}
          </div>
        </div>
        {!atBottom && (
          <button
            type="button"
            onClick={goToNewest}
            aria-label={newBelow > 0 ? t("newMessagesCount", { count: newBelow }) : t("goToNewest")}
            title={t("goToNewest")}
            className="absolute right-3 bottom-3 z-10 flex size-11 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-md hover:bg-sunken lg:right-6"
          >
            <ArrowDown className="size-5" aria-hidden />
            {newBelow > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-wa-green px-1 text-[11px] font-bold text-white">
                {newBelow > 99 ? "99+" : newBelow}
              </span>
            )}
          </button>
        )}
      </div>

      {canPost ? (
        <div className="cs-composer">
          {editing && (
            <div className="flex items-start gap-2 px-3 pt-2">
              <div className="min-w-0 flex-1 rounded-md border-l-4 border-ink bg-sunken px-2 py-1 text-sm">
                <p className="font-semibold text-ink">{t("editing")}</p>
                <p className="truncate text-muted">{editing.body}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setText("");
                }}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
                aria-label={t("cancelEdit")}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          )}
          {replyTo && (
            <div className="flex items-start gap-2 px-3 pt-2">
              <div className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-md border border-l-4 border-line border-l-wa-green bg-sunken text-sm">
                <div className="min-w-0 flex-1 px-2 py-1">
                  <p className="truncate font-semibold text-wa-green">
                    {t("replyingTo", {
                      name: replyTo.senderId === meId ? t("you") : nameOf(replyTo.senderId),
                    })}
                    {quotes[replyTo.id] ? ` · ${chatNameOf(quotes[replyTo.id]!)}` : ""}
                  </p>
                  <p className="truncate text-muted">{snippet(replyTo)}</p>
                </div>
                {replyTo.file && fileKind(replyTo.file.mime) === "image" && (
                  <ChatPhoto
                    src={fileUrl(replyTo.file)}
                    alt={replyTo.file.name}
                    className="size-12 shrink-0 object-cover"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
                aria-label={t("cancelReply")}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          )}
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label={t("mentionSomeone")}
              className="max-h-56 overflow-y-auto border-b border-line"
            >
              {suggestions.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === 0}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickMention(p)}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2 px-4 text-left hover:bg-sunken",
                      i === 0 && "bg-sunken/60",
                    )}
                  >
                    <span className="font-semibold text-wa-green">@</span>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {outbox.length > 0 && !recording && (
            <div className="border-b border-line px-3 pt-1 pb-2">
              <p className="text-sm text-muted" aria-live="polite">
                {t("readyToSend", { count: outbox.length })}
              </p>
              <ul className="flex gap-3 overflow-x-auto pt-3 pr-3 pb-1">
                {outbox.map((item) => (
                  <li key={item.id} className="relative flex w-28 shrink-0 flex-col gap-1.5">
                    {item.preview ? (
                      // eslint-disable-next-line @next/next/no-img-element -- local preview (blob URL)
                      <img
                        src={item.preview}
                        alt={item.file.name}
                        className="size-28 rounded-2xl object-cover shadow-sm"
                      />
                    ) : (
                      <span className="flex size-28 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-sunken px-1 text-center">
                        <FileTypeIcon
                          name={item.file.name}
                          mime={item.file.type}
                          className="size-6"
                        />
                        <span className="w-full truncate text-[10px]">{item.file.name}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFromOutbox(item.id)}
                      aria-label={t("removeFile", { name: item.file.name })}
                      className="absolute -top-2.5 -right-2.5 flex size-7 items-center justify-center rounded-full bg-text text-surface shadow pointer-coarse:size-9"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                    {
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => setOutboxCaption(item.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            inputRef.current?.form?.requestSubmit();
                          }
                        }}
                        placeholder={t("captionThis")}
                        aria-label={t("captionFor", { name: item.file.name })}
                        className="min-h-9 w-full rounded-full border border-line bg-surface px-3 text-base sm:text-xs"
                      />
                    }
                  </li>
                ))}
              </ul>
            </div>
          )}
          {recording ? (
            <div className="flex items-center gap-3 p-2 lg:p-3">
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="flex size-12 items-center justify-center rounded-full text-muted hover:bg-sunken"
                aria-label={t("cancelVoice")}
              >
                <X className="size-5" aria-hidden />
              </button>
              <span
                className="flex flex-1 items-center gap-2 font-semibold text-red"
                aria-live="polite"
              >
                <span className="size-3 animate-pulse rounded-full bg-red" aria-hidden />
                {t("recording")} {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="send-glow flex size-12 items-center justify-center rounded-full bg-wa-green text-white"
                aria-label={t("sendVoice")}
              >
                <Send className="size-5" aria-hidden />
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="flex items-end gap-1.5 p-2 lg:p-3">
              <input
                ref={fileRef}
                type="file"
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  addFiles(files);
                }}
              />
              {/* One "+" menu for every attach option (a file, or a poll), instead of a
                  separate always-visible button for each. */}
              <div className="relative shrink-0" data-attach-menu>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAttachMenuOpen((v) => !v)}
                  aria-expanded={attachMenuOpen}
                  aria-label={t("attach")}
                  className="flex size-12 items-center justify-center rounded-full text-muted hover:bg-sunken"
                >
                  <Plus
                    className={cn(
                      "size-5 transition-transform duration-150 motion-reduce:transition-none",
                      attachMenuOpen && "rotate-45",
                    )}
                    aria-hidden
                  />
                </button>
                {attachMenuOpen && (
                  <div
                    role="menu"
                    className="absolute bottom-full left-0 z-20 mb-2 flex flex-col gap-0.5 rounded-2xl border border-line bg-surface p-1.5 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        fileRef.current?.click();
                      }}
                      className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap hover:bg-sunken"
                    >
                      <Paperclip className="size-4" aria-hidden /> {t("attach")}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setCreatingPoll(true);
                      }}
                      className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap hover:bg-sunken"
                    >
                      <BarChart3 className="size-4" aria-hidden /> {t("createPoll")}
                    </button>
                    {canSubmitStats && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          setCreatingStats(true);
                        }}
                        className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap hover:bg-sunken"
                      >
                        <BarChart3 className="size-4" aria-hidden /> {ts("submitStats")}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <label className="sr-only" htmlFor="message">
                {t("typeMessage")}
              </label>
              <textarea
                id="message"
                ref={inputRef}
                rows={1}
                value={text}
                maxLength={10000}
                onChange={(e) =>
                  onTextChange(e.target.value, e.target.selectionStart ?? e.target.value.length)
                }
                onPaste={(e) => {
                  const files = filesFrom(e.clipboardData);
                  // Copied text stays text (Word / Excel also offer a picture of it).
                  if (files.length === 0 || e.clipboardData.getData("text/plain").trim()) return;
                  e.preventDefault();
                  addFiles(files);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && mentionQuery !== null) {
                    setMentionQuery(null);
                    return;
                  }
                  if (e.key === "ArrowUp" && !text && !editing && outbox.length === 0) {
                    // ↑ in an empty box edits my last message (within 1 hour).
                    const last = [...messages]
                      .reverse()
                      .find(
                        (x) =>
                          x.senderId === meId &&
                          x.kind === "text" &&
                          !!x.body &&
                          !x.deleted &&
                          !x.id.startsWith("tmp-") &&
                          Date.now() - new Date(x.createdAt).getTime() < 60 * 60_000,
                      );
                    if (last) {
                      e.preventDefault();
                      setEditing(last);
                      setReplyTo(null);
                      setText(last.body);
                    }
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (suggestions[0]) pickMention(suggestions[0]);
                    else e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  outbox.length > 0
                    ? t("addCaption")
                    : members.length > 0
                      ? t("typeMessageMention")
                      : t("typeMessage")
                }
                className={cn(
                  "cs-input max-h-[40dvh] min-h-12 chat-scrollbar flex-1 resize-none rounded-3xl border px-4 py-3 text-base transition-[border-color] duration-150 placeholder:text-muted motion-reduce:transition-none",
                  composerAtMax ? "overflow-y-auto" : "overflow-y-hidden",
                )}
              />
              {text.trim() || outbox.length > 0 ? (
                <button
                  type="submit"
                  disabled={busy}
                  className="cs-send flex size-12 shrink-0 items-center justify-center rounded-full shadow-md disabled:opacity-50"
                  aria-label={t("send")}
                >
                  <Send className="size-5" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void startRecording()}
                  className="cs-send flex size-12 shrink-0 items-center justify-center rounded-full shadow-md disabled:opacity-50"
                  aria-label={t("recordVoice")}
                >
                  {uploading ? (
                    <Square className="size-4 animate-pulse" aria-hidden />
                  ) : (
                    <Mic className="size-5" aria-hidden />
                  )}
                </button>
              )}
            </form>
          )}
        </div>
      ) : (
        <p className="border-t border-line px-4 py-3 text-center text-sm text-muted">
          {kind === "announcement" || !adminsOnly ? t("announcementsOnly") : t("adminsOnlyNotice")}
        </p>
      )}
      <CenterPopup
        open={emojiFor !== null}
        onOpenChange={(open) => !open && setEmojiFor(null)}
        title={t("moreEmojis")}
      >
        <div className="max-h-[60dvh] overflow-y-auto">
          {EMOJI_GROUPS.map((group) => (
            <section key={group.key} className="mb-3">
              <h3 className="mb-1 text-xs font-semibold text-muted">
                {t(`emojiGroups.${group.key}`)}
              </h3>
              <div className="grid grid-cols-8 gap-0.5">
                {group.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      const target = emojiFor;
                      setEmojiFor(null);
                      if (target) react(target, emoji);
                    }}
                    className="flex aspect-square min-h-10 items-center justify-center rounded-lg text-2xl hover:bg-sunken"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </CenterPopup>
      {creatingPoll && (
        <CreatePollSheet conversationId={conversationId} onClose={() => setCreatingPoll(false)} />
      )}
      {creatingStats && (
        <SubmitStatsSheet
          conversationId={conversationId}
          templates={statsTemplates}
          teamName={statsTeamName}
          teamChoices={statsTeamChoices}
          employeeName={nameOf(meId)}
          onClose={() => setCreatingStats(false)}
        />
      )}
      {forwarding && (
        <ForwardSheet
          messageIds={forwarding}
          onClose={() => {
            setForwarding(null);
            if (selectMode) exitSelectMode();
          }}
        />
      )}
      {infoFor && (
        <MessageInfoSheet
          message={infoFor}
          readAt={readAt}
          deliveredAt={deliveredAt}
          meId={meId}
          nameOf={(id) => nameOf(id)}
          onClose={() => setInfoFor(null)}
        />
      )}
      {lightboxIndex !== null && (
        <ImageLightbox
          images={allPhotos.map((p) => ({
            ...p,
            sender: p.senderId === meId ? t("you") : nameOf(p.senderId),
            sentAt: `${day(p.createdAt)}, ${time(p.createdAt)}`,
            // "Message <name>" only for someone else's photo in a group — in a DM
            // you are already talking to them personally.
            canMessageSender: kind !== "dm" && !!p.senderId && p.senderId !== meId,
          }))}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onForward={(i) => {
            const photo = allPhotos[i];
            if (!photo || photo.messageId.startsWith("tmp-")) return;
            setLightboxIndex(null);
            setForwarding([photo.messageId]);
          }}
          onPin={
            canPost
              ? (i) => {
                  const photo = allPhotos[i];
                  const msg = photo && messages.find((x) => x.id === photo.messageId);
                  if (!msg || msg.id.startsWith("tmp-")) return;
                  pinMessage(pinned?.id === msg.id ? null : msg);
                }
              : undefined
          }
          isPinned={(i) => !!pinned && allPhotos[i]?.messageId === pinned.id}
          onMessageSender={(i) => {
            const photo = allPhotos[i];
            if (!photo?.senderId) return;
            setLightboxIndex(null);
            replyPrivately(photo.senderId, photo.messageId);
          }}
        />
      )}
      {(error || uploading) && (
        <div className="px-3 pb-3">
          {uploading ? (
            <p className="text-sm text-muted">{t("uploading")}</p>
          ) : (
            <ErrorText>{error}</ErrorText>
          )}
        </div>
      )}
    </div>
  );
}
