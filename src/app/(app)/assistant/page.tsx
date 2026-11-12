import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AiAccessRequest } from "@/components/ai/ai-access-request";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { getCurrentEmployee } from "@/lib/session";
import { aiConfigured } from "@/server/ai";
import { loadMyAiAccess } from "@/server/ai-access";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ai"))("title") };
}

/**
 * Task Assistant (AI): ask about your work; it only suggests tasks, you confirm.
 * Super Admin and Admins use it straight away; others ask the Super Admin first.
 */
export default async function AssistantPage() {
  const t = await getTranslations("ai");
  const access = await loadMyAiAccess(await getCurrentEmployee());
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold lg:text-3xl">{t("title")}</h1>
      {!aiConfigured() || access.ai ? (
        <AssistantChat ready={aiConfigured()} />
      ) : (
        <AiAccessRequest kind="ai" pending={access.pending.includes("ai")} canAsk={access.canAsk} />
      )}
    </div>
  );
}
