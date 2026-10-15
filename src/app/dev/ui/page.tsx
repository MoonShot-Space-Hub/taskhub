import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DesignPreview } from "./design-preview";

export const metadata: Metadata = { title: "Design preview", robots: { index: false } };

// Public design preview for the people building the app. Contains no data.
export default async function DevUiPage() {
  const t = await getTranslations("devUi");
  return (
    <main className="mx-auto w-full max-w-[560px] px-4 py-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="mt-1 text-muted">{t("intro")}</p>
      <DesignPreview />
    </main>
  );
}
