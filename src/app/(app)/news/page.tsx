import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NewsView } from "@/components/news/news-view";
import { getCurrentEmployee } from "@/lib/session";
import { loadResearchNews } from "@/server/research-news";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("news"))("title") };
}

/** Knowledge → News: the latest stories per department, pushed in by MV Research Lab. */
export default async function NewsPage() {
  await getCurrentEmployee();
  const news = await loadResearchNews();
  return <NewsView news={news} />;
}
