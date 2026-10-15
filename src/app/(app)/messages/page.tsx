import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/coming-soon";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("messages"))("title") };
}

// Messaging arrives in Phase 3.
export default async function MessagesPage() {
  return <ComingSoon title={(await getTranslations("messages"))("title")} />;
}
