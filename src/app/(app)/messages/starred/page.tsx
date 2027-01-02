import { ArrowLeft, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { loadDirectory } from "@/server/directory";
import { loadStarred } from "@/server/chat-extras";
import { loadMyConversations } from "@/server/message-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("starredTitle") };
}

/** Starred messages from all my chats, newest first. Tap one to jump to it. */
export default async function StarredPage({ searchParams }: PageProps<"/messages/starred">) {
  const { chat } = await searchParams;
  // From a chat's profile: only that chat's stars, and back goes to the profile.
  const chatId = typeof chat === "string" && /^[0-9a-f-]{36}$/i.test(chat) ? chat : undefined;
  const t = await getTranslations("messages");
  const format = await getFormatter();
  const [starred, chats, { people, teams }] = await Promise.all([
    loadStarred(chatId),
    loadMyConversations(),
    loadDirectory(),
  ]);
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? "—";
  const chatTitle = (id: string) => {
    const c = chats.find((x) => x.id === id);
    if (!c) return "";
    if (c.kind === "dm") return personName(c.otherEmployeeId);
    if (c.kind === "team") return teams.find((x) => x.id === c.teamId)?.name ?? c.title;
    return c.title;
  };

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl border border-line p-4">
      <header className="flex items-center gap-2">
        <Link
          data-back-link
          href={chatId ? `/messages/${chatId}/info` : "/messages"}
          className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToChats")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Star className="size-5 fill-current text-haldi" aria-hidden /> {t("starredTitle")}
        </h1>
      </header>
      {starred.length === 0 ? (
        <p className="py-10 text-center text-muted">{t("starredEmpty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {starred.map((m) => (
            <li key={m.id}>
              <Link
                href={`/messages/${m.conversationId}#msg-${m.id}`}
                className="flex flex-col gap-0.5 px-2 py-3 hover:bg-sunken"
              >
                <span className="text-xs text-muted">
                  {personName(m.senderId)} → {chatTitle(m.conversationId)} ·{" "}
                  {format.dateTime(new Date(m.createdAt), {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
                <span className="line-clamp-3 whitespace-pre-wrap">{m.body || "📎"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
