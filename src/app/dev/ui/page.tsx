import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ClayIcon } from "@/components/ui/clay-icon";
import { PAGE_COLORS, type PageKey } from "@/lib/page-theme";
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
      {/* Every page's 3D header icon in its own colour, large, so a new or changed
          icon can be checked at a glance. */}
      <h2 className="mt-8 mb-3 text-lg font-bold">{t("headerIcons")}</h2>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {(Object.keys(PAGE_COLORS) as PageKey[]).map((page) => (
          <li
            key={page}
            className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface p-2 text-xs text-muted"
          >
            <ClayIcon page={page} className="h-28 w-24" />
            {page}
          </li>
        ))}
      </ul>
    </main>
  );
}
