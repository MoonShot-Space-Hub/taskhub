import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ImportFlow } from "./import-flow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("importTeam"))("title") };
}

export default async function ImportPage() {
  const t = await getTranslations("importTeam");
  const tc = await getTranslations("common");
  return (
    <>
      <Link
        data-back-link
        href="/admin"
        className="mb-2 inline-flex min-h-11 items-center gap-2 text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="adminImport" title={t("title")} subtitle={t("intro")} />
      <p className="mt-2 font-mono text-xs break-words text-muted">{t("columns")}</p>
      <ImportFlow />
    </>
  );
}
