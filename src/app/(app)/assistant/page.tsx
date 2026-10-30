import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { aiConfigured } from "@/server/ai";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ai"))("title") };
}

/** Task Assistant (AI): ask about your work; it only suggests tasks, you confirm. */
export default async function AssistantPage() {
  const t = await getTranslations("ai");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      <AssistantChat ready={aiConfigured()} />
    </div>
  );
}
