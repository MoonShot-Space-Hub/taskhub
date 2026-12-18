import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TaskImport } from "@/components/tasks/task-import";

/** Large imports make many tasks one after another: allow up to 5 minutes. */
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("taskImport"))("title") };
}

/** Import many tasks at once from an Excel sheet (checked first; all or nothing). */
export default async function TaskImportPage() {
  const t = await getTranslations("taskImport");
  const tc = await getTranslations("common");
  return (
    <div className="flex w-full flex-col gap-4 lg:max-w-5xl">
      <Link
        data-back-link
        href="/tasks"
        className="inline-flex min-h-11 items-center gap-2 self-start text-muted"
      >
        <ArrowLeft className="size-5" aria-hidden /> {tc("back")}
      </Link>
      <PageHeader page="taskImport" title={t("title")} subtitle={t("intro")} />
      <TaskImport />
    </div>
  );
}
