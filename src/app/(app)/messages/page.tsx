import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

// Computers: right side before a chat is picked. Phones show only the list.
export default async function MessagesPage() {
  const t = await getTranslations("messages");
  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line text-muted lg:h-full">
      <MessageCircle className="size-10" aria-hidden />
      <p>{t("pickChat")}</p>
    </div>
  );
}
