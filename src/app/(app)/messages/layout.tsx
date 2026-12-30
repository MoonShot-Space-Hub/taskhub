import { getTranslations } from "next-intl/server";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessagesShell } from "@/components/messages/messages-shell";
import { PageHeader } from "@/components/ui/page-header";
import { loadChatTheme, loadMyChatSkin } from "@/server/chat-theme";
import { loadMyConversations } from "@/server/message-queries";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const t = await getTranslations("messages");
  const tph = await getTranslations("pageHeader");
  const [conversations, mySkin, company] = await Promise.all([
    loadMyConversations(),
    loadMyChatSkin(),
    loadChatTheme(),
  ]);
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
          <ConversationList
            conversations={conversations}
            mySkin={mySkin}
            companySkin={company.skin}
          />
        </>
      }
    >
      {children}
    </MessagesShell>
  );
}
