import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChatView } from "@/components/messages/chat-view";
import { canIPostAnnouncement } from "@/server/announcements";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";
import { markRead } from "@/server/messages";
import { loadConversation } from "@/server/message-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

export default async function ChatPage({ params }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const me = await getCurrentEmployee();
  const t = await getTranslations("messages");
  const conversation = await loadConversation(id); // null unless I am a member (RLS)
  if (!conversation) notFound();
  await markRead(me, id);

  const { teams, people } = await loadDirectory();
  const nameOf = (pid: string) => people.find((p) => p.id === pid)?.name ?? "—";
  const other = conversation.memberIds.find((m) => m !== me.id);
  const title =
    conversation.kind === "dm"
      ? nameOf(other ?? "")
      : conversation.kind === "team"
        ? (teams.find((x) => x.id === conversation.teamId)?.name ?? conversation.title)
        : conversation.title;
  const subtitle =
    conversation.kind === "dm"
      ? ""
      : conversation.kind === "announcement"
        ? t("announcementHint")
        : t("members", { count: conversation.memberIds.length });

  return (
    <ChatView
      key={conversation.id}
      conversationId={conversation.id}
      kind={conversation.kind}
      otherId={conversation.kind === "dm" ? (other ?? null) : null}
      otherLastSeen={people.find((p) => p.id === other)?.lastSeenAt ?? null}
      initialReadAt={conversation.readAt}
      initialDeliveredAt={conversation.deliveredAt}
      tickObserverIds={conversation.tickObserverIds}
      photoFileId={conversation.photoFileId}
      title={title}
      subtitle={subtitle}
      initialMessages={conversation.messages}
      initialHasOlder={conversation.hasOlder}
      loadFailed={conversation.loadFailed}
      members={conversation.memberIds
        .filter((m) => m !== me.id)
        .map((m) => ({ id: m, name: nameOf(m) }))
        .filter((m) => m.name !== "—")}
      canPost={conversation.kind !== "announcement" || (await canIPostAnnouncement(me))}
    />
  );
}
