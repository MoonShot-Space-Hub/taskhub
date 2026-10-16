import { getTranslations } from "next-intl/server";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessagesShell } from "@/components/messages/messages-shell";
import { loadMyConversations } from "@/server/message-queries";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const t = await getTranslations("messages");
  const conversations = await loadMyConversations();
  return (
    <MessagesShell
      list={
        <>
          <h1 className="mb-4 text-2xl font-bold lg:text-3xl">{t("title")}</h1>
          <ConversationList conversations={conversations} />
        </>
      }
    >
      {children}
    </MessagesShell>
  );
}
