import { getTranslations } from "next-intl/server";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessagesShell } from "@/components/messages/messages-shell";
import { PageHeader } from "@/components/ui/page-header";
import { loadMyConversations } from "@/server/message-queries";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const t = await getTranslations("messages");
  const tph = await getTranslations("pageHeader");
  const conversations = await loadMyConversations();
  return (
    <MessagesShell
      list={
        <>
          <PageHeader
            page="messages"
            title={t("title")}
            subtitle={tph("messages")}
            className="mb-3"
          />
          <ConversationList conversations={conversations} />
        </>
      }
    >
      {children}
    </MessagesShell>
  );
}
