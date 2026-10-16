"use client";

import { ArrowLeft, Pin, Send } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { markReadAction, sendMessageAction } from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/server/message-queries";

type Props = {
  conversationId: string;
  title: string;
  subtitle: string;
  initialMessages: ChatMessage[];
  canPost: boolean;
};

/** One chat. New messages arrive live (Supabase Realtime, filtered by Row Level Security). */
export function ChatView({ conversationId, title, subtitle, initialMessages, canPost }: Props) {
  const t = useTranslations("messages");
  const te = useTranslations("errors");
  const format = useFormatter();
  const { names, meId, openNewTask } = useTaskSheet();
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);

  // Live updates for this chat.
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
          const m = payload.new as {
            id: string;
            sender_id: string | null;
            body: string;
            kind: string;
            created_at: string;
          };
          setMessages((list) =>
            list.some((x) => x.id === m.id)
              ? list
              : [
                  ...list,
                  {
                    id: m.id,
                    senderId: m.sender_id,
                    body: m.body,
                    kind: m.kind,
                    createdAt: m.created_at,
                  },
                ],
          );
          if (m.sender_id !== meId) void markReadAction(conversationId);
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

  function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    setError(null);
    startTransition(async () => {
      const result = await sendMessageAction(conversationId, body);
      if (result.ok) {
        setText("");
        if (result.id) {
          setMessages((list) =>
            list.some((x) => x.id === result.id)
              ? list
              : [
                  ...list,
                  {
                    id: result.id!,
                    senderId: meId,
                    body,
                    kind: "text",
                    createdAt: new Date().toISOString(),
                  },
                ],
          );
        }
      } else {
        setError(te(`chat.${result.error}`));
      }
    });
  }

  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit" });
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { weekday: "long", day: "numeric", month: "long" });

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
            return (
              <li key={m.id} className="flex flex-col">
                {newDay && (
                  <p className="my-2 self-center rounded-full bg-sunken px-3 py-1 text-xs text-muted">
                    {day(m.createdAt)}
                  </p>
                )}
                <div
                  className={cn(
                    "group flex max-w-[85%] flex-col",
                    mine ? "items-end self-end" : "items-start self-start",
                  )}
                >
                  {showName && (
                    <span className="px-1 text-xs font-semibold text-muted">
                      {m.senderId ? (names.people[m.senderId] ?? "—") : t("system")}
                    </span>
                  )}
                  <div
                    className={cn(
                      "rounded-2xl px-3 py-2 break-words whitespace-pre-wrap",
                      mine ? "rounded-br-sm bg-ink text-ink-foreground" : "rounded-bl-sm bg-sunken",
                    )}
                  >
                    {m.body}
                  </div>
                  <span className="flex items-center gap-1 px-1 text-xs text-muted">
                    {time(m.createdAt)}
                    <button
                      type="button"
                      onClick={() =>
                        openNewTask({
                          title: m.body.slice(0, 300),
                          from: { kind: "message", id: m.id },
                        })
                      }
                      className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 font-semibold text-ink hover:bg-sunken"
                    >
                      <Pin className="size-3.5" aria-hidden /> {t("makeTask")}
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <div ref={bottomRef} />
      </div>

      {canPost ? (
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-2 lg:p-3">
          <label className="sr-only" htmlFor="message">
            {t("typeMessage")}
          </label>
          <textarea
            id="message"
            rows={1}
            value={text}
            maxLength={10000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={t("typeMessage")}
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
