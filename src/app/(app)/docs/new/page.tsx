import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DocEditor } from "@/components/docs/doc-editor";
import { canEditDoc } from "@/lib/docs";
import { getCurrentEmployee } from "@/lib/session";
import { loadDirectory } from "@/server/directory";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("docs"))("newPage") };
}

/** Write a new page for my team (or company-wide, for leaders). */
export default async function NewDocPage() {
  const me = await getCurrentEmployee();
  const t = await getTranslations("docs");
  const { teams } = await loadDirectory();
  const choices = [
    ...(canEditDoc(me, null) ? [{ id: "", name: t("companyWide") }] : []),
    ...teams
      .filter((x) => !x.isHidden && canEditDoc(me, x.id))
      .map((x) => ({ id: x.id, name: x.name })),
  ];
  if (choices.length === 0) notFound();
  // My own team first.
  const first = choices.find((c) => c.id === me.mainTeamId) ?? choices[0]!;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <p className="text-sm">
        <Link href="/docs" className="text-ink underline">
          {t("allPages")}
        </Link>
      </p>
      <h1 className="text-2xl font-bold lg:text-3xl">{t("newPage")}</h1>
      <DocEditor id={null} title="" body="" version={null} teams={choices} teamId={first.id} />
    </div>
  );
}
