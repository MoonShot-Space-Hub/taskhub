import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DesignPreview } from "./design-preview";

export const metadata: Metadata = { title: "Design preview", robots: { index: false } };

// Design preview for the people building the app. Contains no data. Not shown on the
// live site (Vercel production); tests and preview deployments still use it.
export default async function DevUiPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  const t = await getTranslations("devUi");
  return (
    <main className="mx-auto w-full max-w-[560px] px-4 py-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="mt-1 text-muted">{t("intro")}</p>
      <DesignPreview />
    </main>
  );
}
