import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/coming-soon";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tasks"))("title") };
}

// Tasks arrive in Phase 2.
export default async function TasksPage() {
  return <ComingSoon title={(await getTranslations("tasks"))("title")} />;
}
