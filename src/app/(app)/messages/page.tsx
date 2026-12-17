import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { type HomeTipKey, MessagesHome } from "@/components/messages/messages-home";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

// Computers: the right side before a chat is picked — no chat opens by itself.
// Phones show only the list.
export default async function MessagesPage() {
  const t = await getTranslations("messages");
  const tips: HomeTipKey[] = ["pin", "esc", "format", "unread"];
  return (
    <MessagesHome
      heading={t("pickChatHeading")}
      text={t("pickChat")}
      tipsTitle={t("homeTipsTitle")}
      tips={tips.map((key) => ({ key, text: t(`homeTips.${key}`) }))}
    />
  );
}
