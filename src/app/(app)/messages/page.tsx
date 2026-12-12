import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MessagesHome } from "@/components/messages/messages-home";
import { loadMyConversations } from "@/server/message-queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

// Computers: right side before a chat is picked (opens MV Announcements by itself, if
// the person has access — see MessagesHome). Phones show only the list.
export default async function MessagesPage() {
  const t = await getTranslations("messages");
  const conversations = await loadMyConversations();
  const announcementId = conversations.find((c) => c.kind === "announcement")?.id ?? null;
  return (
    <MessagesHome
      announcementId={announcementId}
      pickChatHeading={t("pickChatHeading")}
      pickChatText={t("pickChat")}
    />
  );
}
