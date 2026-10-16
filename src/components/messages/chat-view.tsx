"use client";

import { ArrowLeft, Pin, Reply, Send, SmilePlus, X } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  markReadAction,
  sendMessageAction,
  toggleReactionAction,
} from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ChatMessage, Reaction } from "@/server/message-queries";

const EMOJIS = ["👍", "✅", "🙏", "❤️", "😂"] as const;

type Props = {
  conversationId: string;
  title: string;
  subtitle: string;
  initialMessages: ChatMessage[];
  /** Other people in this chat (for @mentions). */
  members: { id: string; name: string }[];
  canPost: boolean;
};

type DbMessage = {
  id: string;
  sender_id: string | null;
  body: string;
  kind: string;
  created_at: string;
  reply_to: string | null;
  mentions: string[] | null;
};

const fromDb = (m: DbMessage): ChatMessage => ({
  id: m.id,
  senderId: m.sender_id,
  body: m.body,
  kind: m.kind,
  createdAt: m.created_at,
  replyTo: m.reply_to,
  mentions: m.mentions ?? [],
  reactions: [],
});

function applyReaction(reactions: Reaction[], emoji: string, who: string, on: boolean): Reaction[] {
  const list = EMOJIS.map((e) => {
    const by = reactions.find((r) => r.emoji === e)?.by ?? [];
    if (e !== emoji) return { emoji: e, by };
    const rest = by.filter((x) => x !== who);
    return { emoji: e, by: on ? [...rest, who] : rest };
  });
  return list.filter((r) => r.by.length > 0);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One chat. New messages and 👍 arrive live (Supabase Realtime, Row Level Security).
 * Reply quotes a message (like WhatsApp); typing @ suggests people in this chat.
 */
export function ChatView({
  conversationId,
  title,
  subtitle,
  initialMessages,
  members,
  canPost,
}: Props) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const format = useFormatter();
  const { names, meId, openNewTask } = useTaskSheet();
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const nameOf = (id: string | null) => (id ? (names.people[id] ?? "—") : t("system"));

  // Live updates for this chat: new messages and reactions.
  useEffect(() => {
    const supabase = createBrowserSupabase();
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
        (payload) => {
          const m = fromDb(payload.new as DbMessage);
          setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
          if (m.senderId !== meId) void markReadAction(conversationId);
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
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, meId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  // --- @mentions --------------------------------------------------------------
  const suggestions =
    mentionQuery === null
      ? []
      : members
          .filter((m) => m.name.toLowerCase().includes(mentionQuery.toLowerCase()))
          .slice(0, 6);

  function onTextChange(value: string, caret: number) {
    setText(value);
    const before = value.slice(0, caret);
    const match = /(^|\s)@([^\s@]{0,30})$/.exec(before);
    setMentionQuery(match && members.length > 0 ? (match[2] ?? "") : null);
  }

  function pickMention(person: { id: string; name: string }) {
    const el = inputRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${person.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setPicked((list) => (list.some((p) => p.id === person.id) ? list : [...list, person]));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  }

  // --- sending ------------------------------------------------------------------
  function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const mentions = picked.filter((p) => body.includes(`@${p.name}`)).map((p) => p.id);
    const reply = replyTo;
    setError(null);
    startTransition(async () => {
      const result = await sendMessageAction(conversationId, body, {
        replyTo: reply?.id ?? null,
        mentions,
      });
      if (result.ok) {
        setText("");
        setReplyTo(null);
        setPicked([]);
        setMentionQuery(null);
        if (result.id) {
          const id = result.id;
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
                  },
                ],
          );
        }
      } else {
        setError(te(`chat.${result.error}`));
      }
    });
  }

  function react(message: ChatMessage, emoji: string) {
    setReactFor(null);
    const mine = message.reactions.find((r) => r.emoji === emoji)?.by.includes(meId) ?? false;
    // Show it at once; the live update confirms it.
    setMessages((list) =>
      list.map((m) =>
        m.id === message.id
          ? { ...m, reactions: applyReaction(m.reactions, emoji, meId, !mine) }
          : m,
      ),
    );
    void toggleReactionAction(message.id, emoji);
  }

  function startReply(message: ChatMessage) {
    setReplyTo(message);
    inputRef.current?.focus();
  }

  // --- rendering ----------------------------------------------------------------
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit" });
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { weekday: "long", day: "numeric", month: "long" });

  /** Shows @Name in bold for people who were really mentioned. */
  function renderBody(m: ChatMessage, mine: boolean) {
    const mentionNames = m.mentions.map((id) => names.people[id]).filter(Boolean) as string[];
    if (mentionNames.length === 0) return m.body;
    const pattern = new RegExp(
      `(${mentionNames.map((n) => escapeRegExp(`@${n}`)).join("|")})`,
      "g",
    );
    return m.body.split(pattern).map((part, i) =>
      i % 2 === 1 ? (
        <strong
          key={i}
          className={cn("font-bold", mine ? "underline" : "text-ink")}
          aria-label={part === `@${names.people[meId]}` ? t("mentionedYou") : undefined}
        >
          {part}
        </strong>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
  }

  const snippet = (m: ChatMessage) => (m.body.length > 90 ? `${m.body.slice(0, 89)}…` : m.body);

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface lg:h-[calc(100dvh-5rem)]">
      <header className="flex min-h-14 items-center gap-2 border-b border-line px-2 py-2 lg:px-4">
        <Link
          href="/messages"
          className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken lg:hidden"
          aria-label={t("backToChats")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3 py-4 lg:px-6">
        {messages.length === 0 && <p className="py-10 text-center text-muted">{t("empty")}</p>}
        <ol className="flex flex-col gap-2">
          {messages.map((m, i) => {
            const mine = m.senderId === meId;
            const prev = messages[i - 1];
            const newDay =
              !prev ||
              new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
            const showName = !mine && (!prev || prev.senderId !== m.senderId || newDay);
            const quoted = m.replyTo ? messages.find((x) => x.id === m.replyTo) : null;
            const mentionsMe = m.mentions.includes(meId);
            return (
              <li key={m.id} id={`msg-${m.id}`} className="flex scroll-mt-4 flex-col">
                {newDay && (
                  <p className="my-2 self-center rounded-full bg-sunken px-3 py-1 text-xs text-muted">
                    {day(m.createdAt)}
                  </p>
                )}
                <div
                  className={cn(
                    "flex max-w-[85%] flex-col",
                    mine ? "items-end self-end" : "items-start self-start",
                  )}
                >
                  {showName && (
                    <span className="px-1 text-xs font-semibold text-muted">
                      {nameOf(m.senderId)}
                    </span>
                  )}
                  <div
                    className={cn(
                      "rounded-2xl px-3 py-2 break-words whitespace-pre-wrap",
                      mine ? "rounded-br-sm bg-ink text-ink-foreground" : "rounded-bl-sm bg-sunken",
                      mentionsMe && !mine && "ring-2 ring-haldi",
                    )}
                  >
                    {m.replyTo && (
                      <a
                        href={quoted ? `#msg-${quoted.id}` : undefined}
                        className={cn(
                          "mb-1 block rounded-lg border-l-4 px-2 py-1 text-sm",
                          mine ? "border-ink-foreground/70 bg-white/15" : "border-ink bg-surface",
                        )}
                      >
                        <span className="block font-semibold">
                          {quoted ? nameOf(quoted.senderId) : t("reply")}
                        </span>
                        <span className="line-clamp-2 opacity-90">
                          {quoted ? snippet(quoted) : t("olderMessage")}
                        </span>
                      </a>
                    )}
                    {renderBody(m, mine)}
                  </div>

                  {m.reactions.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {m.reactions.map((r) => {
                        const byMe = r.by.includes(meId);
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => react(m, r.emoji)}
                            aria-pressed={byMe}
                            aria-label={t("reactedBy", {
                              emoji: r.emoji,
                              names: r.by
                                .map((id) => (id === meId ? t("you") : nameOf(id)))
                                .join(", "),
                            })}
                            title={r.by
                              .map((id) => (id === meId ? t("you") : nameOf(id)))
                              .join(", ")}
                            className={cn(
                              "inline-flex min-h-8 items-center gap-1 rounded-full border px-2 text-sm",
                              byMe
                                ? "border-ink bg-ink/10 font-semibold"
                                : "border-line bg-surface",
                            )}
                          >
                            {r.emoji} {r.by.length}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <span className="flex flex-wrap items-center gap-0.5 px-1 text-xs text-muted">
                    {time(m.createdAt)}
                    {canPost && (
                      <button
                        type="button"
                        onClick={() => startReply(m)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 font-semibold text-ink hover:bg-sunken"
                      >
                        <Reply className="size-3.5" aria-hidden /> {t("reply")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReactFor(reactFor === m.id ? null : m.id)}
                      aria-expanded={reactFor === m.id}
                      aria-label={t("react")}
                      className="inline-flex min-h-9 items-center rounded-full px-2 text-ink hover:bg-sunken"
                    >
                      <SmilePlus className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openNewTask({
                          title: m.body.slice(0, 300),
                          from: { kind: "message", id: m.id },
                        })
                      }
                      className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 font-semibold text-ink hover:bg-sunken"
                    >
                      <Pin className="size-3.5" aria-hidden /> {t("makeTask")}
                    </button>
                  </span>

                  {reactFor === m.id && (
                    <div
                      role="group"
                      aria-label={t("react")}
                      className="mt-1 flex gap-1 rounded-full border border-line bg-surface p-1 shadow-sm"
                    >
                      {EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => react(m, emoji)}
                          className="flex size-11 items-center justify-center rounded-full text-xl hover:bg-sunken"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <div ref={bottomRef} />
      </div>

      {canPost ? (
        <div className="border-t border-line">
          {replyTo && (
            <div className="flex items-start gap-2 border-b border-line bg-sunken/60 px-3 py-2">
              <div className="min-w-0 flex-1 border-l-4 border-ink pl-2 text-sm">
                <p className="font-semibold">
                  {t("replyingTo", { name: nameOf(replyTo.senderId) })}
                </p>
                <p className="truncate text-muted">{snippet(replyTo)}</p>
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
                    <span className="font-semibold text-ink">@</span>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={send} className="flex items-end gap-2 p-2 lg:p-3">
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
              onKeyDown={(e) => {
                if (e.key === "Escape" && mentionQuery !== null) {
                  setMentionQuery(null);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (suggestions[0]) pickMention(suggestions[0]);
                  else e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={members.length > 0 ? t("typeMessageMention") : t("typeMessage")}
              className="max-h-36 min-h-12 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-3 text-base placeholder:text-muted"
            />
            <Button
              type="submit"
              size="icon"
              className="size-12"
              disabled={pending || !text.trim()}
              aria-label={t("send")}
            >
              <Send />
            </Button>
          </form>
        </div>
      ) : (
        <p className="border-t border-line px-4 py-3 text-center text-sm text-muted">
          {t("announcementsOnly")}
        </p>
      )}
      {error && (
        <div className="px-3 pb-3">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}
